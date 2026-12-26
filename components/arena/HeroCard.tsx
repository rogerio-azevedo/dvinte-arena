"use client";

import { CharacterAvatar } from "@/components/CharacterAvatar";
import { useCompendium } from "@/components/compendium/CompendiumContext";
import { combatantHasNoConScore, effectiveAbilityScoreDetailed } from "@/lib/rules/ability-damage";
import { getVestige } from "@/lib/rules/binder";
import { publicAc, publicFlatFootedAc, publicTouchAc } from "@/lib/rules/combat/engine";
import { formatMeters } from "@/lib/rules/combat/log-text";
import { holdsByGrappler, holdsOnTarget } from "@/lib/rules/combat/maneuvers";
import { ANIMAL_COMPANION_TRICKS } from "@/lib/rules/companions";
import { isInstantaneousOrExpiredEffect } from "@/lib/rules/effect-duration";
import {
  combatantElevationFeet,
  elevationAt,
  hasTerrain,
  isCombatantAirborne,
} from "@/lib/rules/terrain";
import { getBestFlightCapability, hasAntimagicSuppressionAt } from "@/lib/rules/flight";
import type { CombatState, Combatant, Hold, Team } from "@/lib/rules/types";
import { FloatingPanel } from "./FloatingPanel";

function countVisibleActiveEffects(actor: Combatant): number {
  const effCount = (actor.activeEffects ?? []).filter((e) => !isInstantaneousOrExpiredEffect(e)).length;
  return effCount + (actor.activeTransformation ? 1 : 0) + ((actor.tempHp ?? 0) > 0 ? 1 : 0);
}

function describeHoldForActor(
  actor: Combatant,
  combat: CombatState | undefined,
): { label: string; tooltip: string } | null {
  if (!combat) return null;
  const heldBy = holdsOnTarget(combat, actor.id)[0];
  if (heldBy) {
    const grappler = combat.combatants.find((c) => c.id === heldBy.grapplerId);
    const slotLabel =
      heldBy.memberId &&
      grappler?.naturalSlots?.find((s) => s.id === heldBy.memberId)?.label;
    const grapplerName = grappler?.name ?? heldBy.grapplerId;
    const suffix = slotLabel ? ` — ${slotLabel}` : "";
    const modeNote = heldBy.mode === "adhesive" ? " (Adesivo · Força CD 16)" : "";
    return {
      label: `Preso por ${grapplerName}${suffix}`,
      tooltip: `Agarrado por ${grapplerName}${suffix}${modeNote}. Movimento bloqueado; use Soltar-se, Arte da Fuga ou ataque leve.`,
    };
  }
  const holding: Hold | undefined = holdsByGrappler(combat, actor.id)[0];
  if (holding) {
    const victim = combat.combatants.find((c) => c.id === holding.targetId);
    const victimName = victim?.name ?? holding.targetId;
    return {
      label: `Segurando ${victimName}`,
      tooltip: `Mantendo ${victimName} agarrado. Use Dano no agarrar ou Largar.`,
    };
  }
  return null;
}

export function HeroCard({
  actor,
  combat,
  viewerTeam = "party",
  onRect,
  onOpenEffects,
}: {
  actor: Combatant | null;
  combat?: CombatState;
  viewerTeam?: Team;
  onRect?: (rect: { x: number; y: number; w: number; h: number } | null) => void;
  onOpenEffects?: () => void;
}) {
  const { openEntry } = useCompendium();
  if (!actor || actor.team !== viewerTeam) return null;
  const attack = actor.attacks[0];
  const slots = actor.spellSlots.filter((slot) => slot.max > 0);
  const holdBadge = describeHoldForActor(actor, combat);
  const isProne = actor.conditions.includes("prone");
  const isStaggered = actor.conditions.includes("staggered");
  const isPinned = actor.conditions.includes("pinned");
  const nonlethal = actor.nonlethalDamage ?? 0;
  const tempHp = actor.tempHp ?? 0;
  const activeEffectCount = countVisibleActiveEffects(actor);
  const rangedAc = isProne ? publicAc(actor, combat, "ranged") : null;
  const surfaceElevationFeet = combat && hasTerrain(combat.map) ? elevationAt(combat.map, actor.position) : 0;
  const airborne = Boolean(combat && isCombatantAirborne(combat.map, actor));
  const actorElevationFeet = combat ? combatantElevationFeet(combat.map, actor) : 0;
  const relativeAltitudeFeet = Math.max(0, actorElevationFeet - surfaceElevationFeet);
  const flightProfile = combat
    ? getBestFlightCapability(actor, { inAntimagic: hasAntimagicSuppressionAt(combat, actor) })
    : null;
  const elevationFeet = airborne ? 0 : surfaceElevationFeet;
  const noCon = combatantHasNoConScore(actor);
  const conDmg = actor.abilityDamage?.con ?? 0;
  const conDrain = actor.abilityDrain?.con ?? 0;
  const effCon = effectiveAbilityScoreDetailed(actor, "con");
  const boundVestiges = actor.boundVestiges ?? [];
  const activeCompanionTrickLabel = actor.companionMeta
    ? (ANIMAL_COMPANION_TRICKS.find((t) => t.id === actor.activeCompanionCommand?.trickId)
        ?.labelPt ?? "Junto")
    : null;

  return (
    <FloatingPanel
      id="hero"
      title={actor.name}
      defaultX={16}
      defaultY={9999}
      bottomOffset={184}
      onRect={onRect}
      collapsed={
        <p className="max-w-44 truncate text-xs text-[#f3e6d0]">
          <span className="font-semibold text-[#d4a054]">{actor.name}</span> · PV {actor.hp}/{actor.maxHp}
          {nonlethal > 0 ? ` · Cont. ${nonlethal}` : ""}
        </p>
      }
    >
      <div className="w-56">
        <div className="flex items-center gap-2.5">
          {(actor.portrait || actor.miniId?.startsWith("solar-")) && (
            <CharacterAvatar
              name={actor.name}
              portrait={actor.portrait}
              characterId={actor.id}
              tokenId={actor.miniId}
              size="sm"
              shape="rounded"
              framed
            />
          )}
          <div className="min-w-0">
            <p className="text-xs text-[#b9a48a]">
              PV {actor.hp}/{actor.maxHp}
              {tempHp > 0 ? <span className="text-emerald-300"> (+{tempHp})</span> : null} · CA{" "}
              {publicAc(actor, combat)} · Toque {publicTouchAc(actor, combat)} · Surp{" "}
              {publicFlatFootedAc(actor, combat)}
            </p>
            {nonlethal > 0 && (
              <p className="text-[11px] font-medium text-sky-300">
                Contusão {nonlethal} (não letal)
              </p>
            )}
            {attack && (
              <p className="mt-0.5 truncate text-xs text-[#f3e6d0]">
                {attack.name} · {attack.damage}
                {attack.damageBonus ? `+${attack.damageBonus}` : ""}
              </p>
            )}
          </div>
        </div>
        {onOpenEffects && (
          <button
            type="button"
            data-testid="hero-card-effects-btn"
            onClick={onOpenEffects}
            className={`mt-1.5 flex w-full items-center justify-between rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
              activeEffectCount > 0
                ? "border-[#d4a054]/55 bg-[#261a11] text-[#f0c36a] hover:border-[#f0c36a]"
                : "border-[#3a2a1c] bg-[#1a120d] text-[#b9a48a] hover:border-[#d4a054]/60 hover:text-[#f0c36a]"
            }`}
          >
            <span>
              {activeEffectCount > 0
                ? `✨ ${activeEffectCount} ${activeEffectCount === 1 ? "efeito ativo" : "efeitos ativos"}`
                : "Ficha viva / Efeitos"}
            </span>
            <span className="text-[10px] opacity-80">Ver →</span>
          </button>
        )}
        {actor.companionMeta && (
          <p
            role="status"
            className="mt-1.5 rounded-lg border border-amber-400/50 bg-amber-950/75 px-2 py-1 text-[11px] font-medium text-amber-100"
          >
            Companheiro Animal{actor.hasCompanionLink ? " · Elo" : ""} · Comando:{" "}
            {activeCompanionTrickLabel}
          </p>
        )}
        {actor.restraint && (
          <p
            role="status"
            className="mt-1.5 rounded-lg border border-teal-500/60 bg-teal-950/85 px-2 py-1 text-[11px] font-medium text-teal-100"
          >
            ⛓ Algemado ({actor.restraint.label}) · Indefeso (Força CD {actor.restraint.strengthDc} / Fuga CD {actor.restraint.useRopeDc})
          </p>
        )}
        {isPinned && (
          <p
            role="status"
            className="mt-1.5 rounded-lg border border-orange-500/60 bg-orange-950/85 px-2 py-1 text-[11px] font-medium text-orange-100"
          >
            ⛓ Imobilizado · sem DES na CA · escape com Agarrar ou Arte da Fuga
          </p>
        )}
        {isStaggered && (
          <p
            role="status"
            className="mt-1.5 rounded-lg border border-amber-500/60 bg-amber-950/85 px-2 py-1 text-[11px] font-medium text-amber-100"
          >
            ⚠ Cambaleante · apenas 1 ação padrão ou de movimento
          </p>
        )}
        {airborne && (
          <p
            role="status"
            title="Em voo (D&D 3.5): flutuando no ar não concede +1 automático de terreno elevado."
            className="mt-1.5 rounded-lg border border-sky-400/55 bg-sky-950/90 px-2 py-1 text-[11px] font-medium text-sky-100"
          >
            ✦ Em voo · +{formatMeters(relativeAltitudeFeet)} do solo
            {relativeAltitudeFeet !== actorElevationFeet ? ` (alt. ${formatMeters(actorElevationFeet)})` : ""}
            {flightProfile ? ` · ${flightProfile.rules.labelPt}` : ""}
          </p>
        )}
        {!airborne && flightProfile && (
          <p
            role="status"
            className="mt-1.5 rounded-lg border border-sky-500/35 bg-sky-950/55 px-2 py-1 text-[11px] font-medium text-sky-200"
          >
            ✦ Voo disponível · {formatMeters(flightProfile.effectiveSpeedFeet)} ({flightProfile.rules.labelPt})
          </p>
        )}
        {elevationFeet > 0 && (
          <p
            role="status"
            className="mt-1.5 rounded-lg border border-[#f0c36a]/50 bg-[#4a2e12]/90 px-2 py-1 text-[11px] font-medium text-[#fde68a]"
          >
            ▲ Elevado ({formatMeters(elevationFeet)}) · +1 corpo a corpo
          </p>
        )}
        {holdBadge && (
          <p
            role="status"
            title={`${holdBadge.tooltip} Clique para ver a regra de Agarrar no Compêndio.`}
            onClick={() => openEntry("rule-grapple", { kind: "rule" })}
            className="mt-1.5 cursor-pointer rounded-lg border border-[#e08a7a]/60 bg-[#4a1c15]/90 px-2 py-1 text-[11px] font-medium text-[#ffe5dc] hover:brightness-110"
          >
            ⛓ {holdBadge.label}
          </p>
        )}
        {isProne && (
          <p
            role="status"
            title="Caído: −4 em ataques corpo a corpo; armas à distância bloqueadas (exceto bestas); CA −4 contra corpo a corpo e +4 contra distância. Levantar usa ação de movimento e provoca AoO. Clique para abrir no Compêndio."
            onClick={() => openEntry("condition-prone", { kind: "condition" })}
            className="mt-1.5 cursor-pointer rounded-lg border border-[#e08a7a]/60 bg-[#4a1c15]/90 px-2 py-1 text-[11px] font-medium text-[#ffe5dc] hover:brightness-110"
          >
            ↓ Caído · −4 ataque · CA {rangedAc} dist.
          </p>
        )}
        {slots.length > 0 && (
          <p className="mt-1 text-xs text-[#b9a48a]">
            Magias {slots.map((slot) => `${slot.remaining}/${slot.max}`).join(" · ")}
          </p>
        )}
        {(noCon || conDmg > 0 || conDrain > 0) && (
          <p
            role="status"
            className="mt-1.5 rounded-lg border border-rose-500/60 bg-rose-950/80 px-2 py-1 text-[11px] font-medium text-rose-100"
          >
            {noCon
              ? "Sem CON (Constructo/Imune · Fogo Infernal bloqueado)"
              : `CON ${effCon}/${actor.abilities.con}${conDmg > 0 ? ` · −${conDmg} dano` : ""}${conDrain > 0 ? ` · −${conDrain} dreno` : ""}`}
          </p>
        )}
        {actor.eldritchGlaiveActive && (
          <p
            role="status"
            className="mt-1.5 rounded-lg border border-purple-500/60 bg-purple-950/80 px-2 py-1 text-[11px] font-medium text-purple-100"
          >
            ⚔ Glaive Mística ativa · ameaça {formatMeters(actor.eldritchGlaiveActive.reachFeet)} (AoO)
          </p>
        )}
        {actor.hellfireShieldArmed && (
          <p
            role="status"
            className="mt-1.5 rounded-lg border border-red-500/60 bg-red-950/80 px-2 py-1 text-[11px] font-medium text-red-100"
          >
            🔥 Escudo Infernal armado (pede confirmação · −1 CON)
          </p>
        )}
        {(actor.fiendishResilienceRounds ?? 0) > 0 && (
          <p
            role="status"
            className="mt-1.5 rounded-lg border border-emerald-500/50 bg-emerald-950/75 px-2 py-1 text-[11px] font-medium text-emerald-100"
          >
            ✦ Resiliência Infernal · Cura {actor.fiendishResilienceHeal ?? 1}/rod ({actor.fiendishResilienceRounds} rod.)
          </p>
        )}
        {boundVestiges.length > 0 && (
          <p
            role="status"
            title="Sinal físico, influência e poderes sociais/disfarce ficam sob arbitragem manual em mesa."
            className="mt-1.5 rounded-lg border border-teal-500/50 bg-teal-950/75 px-2 py-1 text-[11px] font-medium text-teal-100"
          >
            ✦ Pacto:{" "}
            {boundVestiges
              .map((p) => {
                const v = getVestige(p.vestigeId);
                return `${v?.namePt ?? p.vestigeId} (${p.pactQuality === "good" ? "Bom" : "Ruim"})`;
              })
              .join(", ")}
          </p>
        )}
      </div>
    </FloatingPanel>
  );
}

export function HeroLine({
  hero,
  combat,
  onOpenEffects,
}: {
  hero: Combatant;
  combat?: CombatState;
  onOpenEffects?: () => void;
}) {
  const slots = hero.spellSlots.filter((slot) => slot.max > 0);
  const holdBadge = describeHoldForActor(hero, combat);
  const isProne = hero.conditions.includes("prone");
  const isStaggered = hero.conditions.includes("staggered");
  const nonlethal = hero.nonlethalDamage ?? 0;
  const tempHp = hero.tempHp ?? 0;
  const activeEffectCount = countVisibleActiveEffects(hero);
  const rangedAc = isProne ? publicAc(hero, combat, "ranged") : null;
  const noCon = combatantHasNoConScore(hero);
  const conDmg = hero.abilityDamage?.con ?? 0;
  const conDrain = hero.abilityDrain?.con ?? 0;
  const effCon = effectiveAbilityScoreDetailed(hero, "con");
  const boundVestiges = hero.boundVestiges ?? [];
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3 pt-2 text-xs text-[#b9a48a]">
      <p className="min-w-0 truncate text-sm font-semibold text-[#d4a054]">{hero.name}</p>
      <p className="shrink-0 text-sm text-[#f3e6d0]">
        PV {hero.hp}/{hero.maxHp}
        {tempHp > 0 ? <span className="ml-1 text-xs text-emerald-300">+{tempHp}</span> : null}
      </p>
      {nonlethal > 0 && (
        <p className="shrink-0 text-xs font-medium text-sky-300">Cont. {nonlethal}</p>
      )}
      <p className="shrink-0">CA {publicAc(hero, combat)}</p>
      {onOpenEffects && (
        <button
          type="button"
          data-testid="hero-line-effects-btn"
          aria-label={
            activeEffectCount > 0
              ? `Abrir ${activeEffectCount} efeitos ativos na ficha`
              : "Abrir ficha viva e efeitos"
          }
          onClick={onOpenEffects}
          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
            activeEffectCount > 0
              ? "border-[#d4a054]/60 bg-[#2a1c12] text-[#f0c36a]"
              : "border-[#3a2a1c] bg-[#1a120d] text-[#b9a48a]"
          }`}
        >
          {activeEffectCount > 0 ? `✨ ${activeEffectCount}` : "Ficha"}
        </button>
      )}
      {hero.companionMeta && (
        <span
          role="status"
          className="rounded border border-amber-400/50 bg-amber-950 px-1.5 py-0.5 text-[10px] font-medium text-amber-100"
        >
          Companheiro ·{" "}
          {ANIMAL_COMPANION_TRICKS.find((t) => t.id === hero.activeCompanionCommand?.trickId)
            ?.labelPt ?? "Junto"}
        </span>
      )}
      {hero.restraint && (
        <span
          role="status"
          className="rounded border border-teal-500/60 bg-teal-950 px-1.5 py-0.5 text-[10px] font-medium text-teal-100"
        >
          ⛓ Algemado
        </span>
      )}
      {isStaggered && (
        <span
          role="status"
          className="rounded border border-amber-500/60 bg-amber-950 px-1.5 py-0.5 text-[10px] font-medium text-amber-100"
        >
          ⚠ Cambaleante
        </span>
      )}
      {holdBadge && (
        <span
          role="status"
          title={holdBadge.tooltip}
          className="rounded border border-[#e08a7a]/60 bg-[#4a1c15] px-1.5 py-0.5 text-[10px] font-medium text-[#ffe5dc]"
        >
          ⛓ {holdBadge.label}
        </span>
      )}
      {isProne && (
        <span
          role="status"
          title="Caído: −4 em ataques corpo a corpo; armas à distância bloqueadas (exceto bestas); CA −4 contra corpo a corpo e +4 contra distância. Levantar usa ação de movimento e provoca AoO."
          className="rounded border border-[#e08a7a]/60 bg-[#4a1c15] px-1.5 py-0.5 text-[10px] font-medium text-[#ffe5dc]"
        >
          ↓ Caído · −4 atq · CA {rangedAc} dist.
        </span>
      )}
      {slots.length > 0 && (
        <p className="min-w-0 truncate">Magias {slots.map((slot) => `${slot.remaining}/${slot.max}`).join(" · ")}</p>
      )}
      {(noCon || conDmg > 0 || conDrain > 0) && (
        <span
          role="status"
          className="rounded border border-rose-500/60 bg-rose-950 px-1.5 py-0.5 text-[10px] font-medium text-rose-100"
        >
          {noCon
            ? "Sem CON"
            : `CON ${effCon}/${hero.abilities.con}${conDmg > 0 ? ` (−${conDmg}d)` : ""}${conDrain > 0 ? ` (−${conDrain}dr)` : ""}`}
        </span>
      )}
      {hero.eldritchGlaiveActive && (
        <span
          role="status"
          className="rounded border border-purple-500/60 bg-purple-950 px-1.5 py-0.5 text-[10px] font-medium text-purple-100"
        >
          ⚔ Glaive 3 m
        </span>
      )}
      {boundVestiges.length > 0 && (
        <span
          role="status"
          className="rounded border border-teal-500/60 bg-teal-950 px-1.5 py-0.5 text-[10px] font-medium text-teal-100"
        >
          ✦{" "}
          {boundVestiges
            .map((p) => {
              const v = getVestige(p.vestigeId);
              return `${v?.namePt ?? p.vestigeId} (${p.pactQuality === "good" ? "Bom" : "Ruim"})`;
            })
            .join(", ")}
        </span>
      )}
    </div>
  );
}
