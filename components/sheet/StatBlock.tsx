import type { BuildSummary } from "@/lib/game/build-character";
import { ABILITIES, formatSigned, formatSpeed } from "@/lib/game/labels";
import type { RollModifier } from "@/lib/rules/types";

function detail(parts: RollModifier[]): string {
  return parts
    .filter((part) => part.value !== 0 || part.label === "base" || part.label === "BBA")
    .map((part) => `${part.label} ${formatSigned(part.value)}`)
    .join(" · ");
}

export function StatBlock({ summary }: { summary: BuildSummary }) {
  return (
    <div className="grid gap-3 text-sm">
      <div className="grid grid-cols-3 gap-2 text-center">
        {ABILITIES.map((ability) => (
          <div key={ability.id} className="rounded-lg bg-[#140f0c] px-1 py-2">
            <div className="text-[10px] uppercase tracking-wider text-[#b9a48a]">{ability.label}</div>
            <div className="text-[#f3e6d0]">{summary.scores[ability.id]}</div>
            <div className="text-xs text-[#d4a054]">{formatSigned(Math.floor((summary.scores[ability.id] - 10) / 2))}</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="CA" value={summary.ac} hint={detail(summary.acParts)} />
        <Stat label="Toque" value={summary.touchAc} hint="Sem armadura, escudo ou natural" />
        <Stat label="Surpreso" value={summary.flatFootedAc} hint="Sem o bônus de Destreza" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Fortitude" value={formatSigned(summary.saves.fort)} hint={detail(summary.saveParts.fort)} />
        <Stat label="Reflexos" value={formatSigned(summary.saves.ref)} hint={detail(summary.saveParts.ref)} />
        <Stat label="Vontade" value={formatSigned(summary.saves.will)} hint={detail(summary.saveParts.will)} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Iniciativa" value={formatSigned(summary.initiative)} hint={detail(summary.initiativeParts)} />
        <Stat label="Deslocamento" value={formatSpeed(summary.speed)} hint={`${summary.speed} pés`} />
        <Stat label="Ataque" value={formatSigned(summary.attack)} hint={detail(summary.attackParts)} />
        <Stat
          label="Dano"
          value={damageLabel(summary)}
          hint={detail(summary.damageParts)}
        />
        {summary.turnUndeadPerDay !== undefined && summary.turnUndeadParts && (
          <Stat
            label="Expulsões/dia"
            value={summary.turnUndeadPerDay}
            hint={detail(summary.turnUndeadParts)}
          />
        )}
        {summary.greaterTurningPerDay !== undefined && summary.greaterTurningParts && (
          <Stat
            label="Expulsões Maiores/dia"
            value={summary.greaterTurningPerDay}
            hint={detail(summary.greaterTurningParts)}
          />
        )}
        {(summary.justiciarLevel ?? 0) >= 1 && (
          <Stat
            label="Sob Custódia / Exaurir"
            value={`+${summary.nonlethalStrikeDice ?? 1}d6 não letal`}
            hint={
              (summary.justiciarLevel ?? 0) >= 2
                ? "Sem −4 com arma branca · +1 dano FOR (Incapacitante) · Agarrar Aprimorado"
                : "Sem −4 com arma branca · Exaurir com alvo exposto"
            }
          />
        )}
        {(summary.streetSavvyBonus ?? 0) > 0 && (
          <Stat
            label="Manha Urbana (manual)"
            value={`+${summary.streetSavvyBonus}`}
            hint="Obter Informação para localizar criminosos (bônus situacional)"
          />
        )}
        {summary.invokingProgression && (
          <Stat
            label="Rajada Mística (Sp)"
            value={
              summary.invokingProgression.hellfireExtraDice > 0
                ? `${summary.invokingProgression.blastDice}d6 (${summary.invokingProgression.totalHellfireBlastDice}d6 Infernal)`
                : `${summary.invokingProgression.blastDice}d6`
            }
            hint={`Bruxo efetivo ${summary.invokingProgression.effectiveInvokingLevel} (real ${summary.invokingProgression.realWarlockLevel}) · NC Invocação ${summary.invokingProgression.invocationCasterLevel}`}
          />
        )}
        {summary.binderProgression && (
          <Stat
            label="Pactuante (NVE)"
            value={`NVE ${summary.binderProgression.effectiveBinderLevel}`}
            hint={`Até ${summary.binderProgression.maxBoundVestiges} vestígio(s) de nv ${summary.binderProgression.maxVestigeLevel}`}
          />
        )}
        {summary.damageReductions && summary.damageReductions.length > 0 && (
          <Stat
            label="Redução de Dano"
            value={summary.damageReductions
              .map((dr) => `RD ${dr.amount}/${dr.bypass ?? "—"}`)
              .join(" · ")}
            hint="RDs distintas não se somam; aplica-se a maior aplicável por ataque"
          />
        )}
        {(summary.fireResistance ?? 0) > 0 && (
          <Stat
            label="Resistência a Fogo"
            value={summary.fireResistance!}
            hint="Resistência passiva ativa em combate"
          />
        )}
        {summary.hasNoConScore && (
          <Stat
            label="Constructo (sem CON)"
            value="CON —"
            hint="Imune a dano de atributo; bloqueia Fogo Infernal"
          />
        )}
        {(summary.druidWildShapePerDay ?? 0) > 0 && (
          <Stat
            label="Forma Selvagem"
            value={`${summary.druidWildShapePerDay}/dia`}
            hint={`Até ${summary.druidWildShapeMaxHours ?? 0} h por uso (baseado no nível de Druida)`}
          />
        )}
        {(summary.spellResistance ?? 0) > 0 && (
          <Stat
            label="Resistência à Magia"
            value={`RM ${summary.spellResistance}`}
            hint={
              (summary.contemplativeLevel ?? 0) >= 7
                ? `Alma Divina (15 + ${summary.contemplativeLevel} nv Contemplativo)`
                : "Resistência passiva ativa contra magias sujeitas a RM"
            }
          />
        )}
        {(summary.divineWholenessMax ?? 0) > 0 && (
          <Stat
            label="Plenitude Divina"
            value={`${summary.divineWholenessMax} PV/dia`}
            hint={`Cura própria distribuível (4 × ${summary.contemplativeLevel} nv Contemplativo)`}
          />
        )}
        {(summary.contemplativeLevel ?? 0) >= 1 && (
          <Stat
            label="Contemplativo"
            value={
              summary.creatureType === "Outsider (Native)"
                ? "Extraplanar (Nativo)"
                : `Nv ${summary.contemplativeLevel}`
            }
            hint={[
              summary.diseaseImmune ? "Saúde Divina (imune a doenças)" : null,
              summary.slipperyMind ? "Mente Escorregadia" : null,
              summary.poisonImmune ? "Corpo Divino (imune a venenos)" : null,
              summary.eternalBody ? "Corpo Eterno (mesa)" : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        )}
        {summary.canonicalHp !== undefined &&
          summary.hpDivergence !== undefined &&
          summary.hpDivergence !== 0 && (
            <Stat
              label="PV Histórico vs. SRD"
              value={`${summary.hp} (SRD ${summary.canonicalHp}, ${summary.hpDivergence >= 0 ? `+${summary.hpDivergence}` : summary.hpDivergence})`}
              hint="PV histórico preservado por delta de rolagem sob importação legada autorizada pelo Mestre"
            />
          )}
      </div>
    </div>
  );
}

function damageLabel(summary: BuildSummary): string {
  const dice = summary.race.size === "small" ? summary.weapon.damageSmall : summary.weapon.damageMedium;
  if (summary.damage === 0) return dice;
  return `${dice} ${formatSigned(summary.damage)}`;
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return (
    <div className="rounded-lg bg-[#140f0c] px-2 py-2" title={hint}>
      <div className="text-[10px] uppercase tracking-wider text-[#b9a48a]">{label}</div>
      <div className="text-[#f3e6d0]">{value}</div>
      <div className="text-[10px] leading-3 text-[#b9a48a]">{hint}</div>
    </div>
  );
}
