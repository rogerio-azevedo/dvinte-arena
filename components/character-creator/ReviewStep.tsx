"use client";

import { tokenLabel } from "@/lib/minis/personal";
import { CharacterAvatar } from "@/components/CharacterAvatar";
import { TokenPreview } from "@/components/TokenPreview";
import { DEITY_CAUSE_ID, FEATS, getCatalogItem, getClericDomain, getDeity } from "@/lib/data/srd";
import type { BuildSummary } from "@/lib/game/build-character";
import { ABILITIES, ALIGNMENT_LABEL, formatSigned, formatSpeed } from "@/lib/game/labels";
import { HERO_TOKENS } from "@/lib/minis/kaykit";
import { visualRole } from "@/lib/minis/token-gear";
import { POINT_BUY_TIERS, abilityModifier } from "@/lib/rules/character";
import { SIZE_LABEL_PT, ageCategoryPt } from "@/lib/rules/physical";
import type {
  AbilityGenerationMethod,
  Alignment,
  CharacterPhysicalProfile,
  CharacterPortrait,
  PointBuyBudget,
} from "@/lib/rules/types";

export interface StepIssue {
  stepIndex: number;
  stepLabel: string;
  message: string;
}

export function ReviewStep({
  name,
  level,
  classId,
  alignment,
  deityId,
  domains,
  weaponId,
  shieldId,
  spells,
  tokenId,
  feats,
  abilityMethod,
  pointBuyBudget,
  profile,
  portrait,
  preview,
  issues,
  onJumpToStep,
}: {
  name: string;
  level: number;
  classId: string;
  alignment: Alignment;
  deityId?: string;
  domains: string[];
  weaponId: string;
  shieldId: string | null;
  spells: string[];
  tokenId: string;
  feats: string[];
  abilityMethod: AbilityGenerationMethod;
  pointBuyBudget: PointBuyBudget;
  profile: CharacterPhysicalProfile;
  portrait?: CharacterPortrait;
  preview: BuildSummary | null;
  issues: StepIssue[];
  onJumpToStep: (index: number) => void;
}) {
  const deity = getDeity(deityId);
  const isCause = classId === "cleric" && deityId === DEITY_CAUSE_ID;
  const selectedToken = HERO_TOKENS.find((t) => t.id === tokenId);
  const archer = visualRole(tokenId) === "ranger";
  const pointBuyTier =
    POINT_BUY_TIERS.find((tier) => tier.points === pointBuyBudget) ?? POINT_BUY_TIERS[2]!;

  if (!preview) {
    return (
      <p className="text-sm text-[#b9a48a]">
        Complete os atributos para visualizar o dossiê final do personagem.
      </p>
    );
  }

  return (
    <div className="grid gap-5">
      {/* Checklist de Prontidão */}
      {issues.length > 0 ? (
        <div className="rounded-xl border border-amber-500/45 bg-amber-950/25 p-3.5 text-xs">
          <p className="font-semibold text-amber-200">
            Faltam {issues.length} {issues.length === 1 ? "ajuste" : "ajustes"} antes de forjar o
            herói:
          </p>
          <ul className="mt-2 space-y-1.5">
            {issues.map((issue) => (
              <li key={`${issue.stepIndex}-${issue.message}`} className="flex items-center justify-between gap-2">
                <span className="text-[#f3e6d0]">
                  <strong className="text-[#efc383]">{issue.stepLabel}:</strong> {issue.message}
                </span>
                <button
                  type="button"
                  onClick={() => onJumpToStep(issue.stepIndex)}
                  className="shrink-0 rounded-full border border-[#d4a054]/50 bg-[#2a1c14] px-2.5 py-0.5 text-[11px] text-[#f5cf82] hover:border-[#d4a054]"
                >
                  Corrigir →
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 px-3.5 py-2.5 text-xs text-emerald-200">
          ✓ Ficha completa e validada pelas regras D&D 3.5. Pronta para entrar em ação!
        </div>
      )}

      {/* Cabeçalho Clássico DVinte — Dados Básicos */}
      <div className="rounded-2xl border border-[#4a3523] bg-[#16100c] p-4">
        <div className="flex flex-wrap items-start gap-4">
          <CharacterAvatar
            name={name.trim() || "Herói"}
            portrait={portrait}
            tokenId={tokenId}
            size="xl"
            shape="rounded"
            framed
          />
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <h2 className="text-2xl font-bold text-[#efc383]">
                {name.trim() || "Sem nome"}
              </h2>
              {profile.title && (
                <p className="text-xs italic text-[#c9af8c]">“{profile.title}”</p>
              )}
              <p className="mt-0.5 text-sm text-[#f3e6d0]">
                {preview.race.name} · {preview.cls.name} · Nível {level} ·{" "}
                <span className="text-[#d4a054]">{ALIGNMENT_LABEL[alignment]}</span>
              </p>
            </div>

            {(deity || isCause) && (
              <p className="text-xs text-[#d4a054]">
                Religião:{" "}
                {deity
                  ? `${deity.name} (${deity.titlePt} · Arma predileta: ${deity.favoredWeaponPt})`
                  : "Causa ou Ideal (sem divindade específica)"}
              </p>
            )}
            {domains.length > 0 && (
              <p className="text-xs text-[#d4a054]">
                Domínios: {domains.map((id) => getClericDomain(id)?.name ?? id).join(" · ")}
              </p>
            )}

            {/* Grade Física */}
            <dl className="grid grid-cols-2 gap-1.5 pt-1 text-xs sm:grid-cols-4">
              <div className="rounded-lg bg-[#110c09] px-2.5 py-1.5">
                <dt className="text-[9px] uppercase text-[#9b866e]">Tamanho</dt>
                <dd className="text-[#f3e6d0]">{SIZE_LABEL_PT[preview.race.size]}</dd>
              </div>
              <div className="rounded-lg bg-[#110c09] px-2.5 py-1.5">
                <dt className="text-[9px] uppercase text-[#9b866e]">Gênero</dt>
                <dd className="text-[#f3e6d0]">{profile.gender ?? "—"}</dd>
              </div>
              <div className="rounded-lg bg-[#110c09] px-2.5 py-1.5">
                <dt className="text-[9px] uppercase text-[#9b866e]">Idade</dt>
                <dd className="text-[#f3e6d0]">
                  {profile.age !== undefined
                    ? `${profile.age} anos (${ageCategoryPt(preview.race.id, profile.age)})`
                    : "—"}
                </dd>
              </div>
              <div className="rounded-lg bg-[#110c09] px-2.5 py-1.5">
                <dt className="text-[9px] uppercase text-[#9b866e]">Altura / Peso</dt>
                <dd className="text-[#f3e6d0]">
                  {profile.heightCm ? `${profile.heightCm} cm` : "—"} /{" "}
                  {profile.weightKg ? `${profile.weightKg} kg` : "—"}
                </dd>
              </div>
              <div className="rounded-lg bg-[#110c09] px-2.5 py-1.5">
                <dt className="text-[9px] uppercase text-[#9b866e]">Olhos</dt>
                <dd className="text-[#f3e6d0]">{profile.eyes ?? "—"}</dd>
              </div>
              <div className="rounded-lg bg-[#110c09] px-2.5 py-1.5">
                <dt className="text-[9px] uppercase text-[#9b866e]">Cabelo</dt>
                <dd className="text-[#f3e6d0]">{profile.hair ?? "—"}</dd>
              </div>
              <div className="rounded-lg bg-[#110c09] px-2.5 py-1.5">
                <dt className="text-[9px] uppercase text-[#9b866e]">Pele</dt>
                <dd className="text-[#f3e6d0]">{profile.skin ?? "—"}</dd>
              </div>
              <div className="rounded-lg bg-[#110c09] px-2.5 py-1.5">
                <dt className="text-[9px] uppercase text-[#9b866e]">Atributos</dt>
                <dd className="text-[#f3e6d0]">
                  {abilityMethod === "rolled-4d6"
                    ? "Rolagem 4d6"
                    : `${pointBuyTier.label} (${pointBuyBudget})`}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {profile.biography && (
          <p className="mt-3 border-t border-[#2a1f16] pt-2.5 text-xs leading-5 text-[#d7c4a9]">
            {profile.biography}
          </p>
        )}
      </div>

      {/* Resumo de Combate + Miniatura 3D */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#140f0c] p-4 text-xs">
          <div className="grid grid-cols-3 gap-2 text-center sm:grid-cols-6">
            {ABILITIES.map((ab) => (
              <div key={ab.id} className="rounded-lg bg-[#1c140e] py-2">
                <div className="text-[9px] uppercase text-[#9b866e]">
                  {ab.label.slice(0, 3)}
                </div>
                <div className="text-base font-bold text-[#f3e6d0]">
                  {preview.scores[ab.id]}
                </div>
                <div className="text-[11px] text-[#d4a054]">
                  {formatSigned(abilityModifier(preview.scores[ab.id]))}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-lg bg-[#1c140e] px-2.5 py-2">
              <span className="block text-[9px] uppercase text-[#9b866e]">Vida (PV)</span>
              <strong className="text-sm text-[#f3e6d0]">{preview.hp}</strong>
            </div>
            <div className="rounded-lg bg-[#1c140e] px-2.5 py-2">
              <span className="block text-[9px] uppercase text-[#9b866e]">Classe de Armadura</span>
              <strong className="text-sm text-[#f3e6d0]">
                {preview.ac} <span className="text-[10px] font-normal text-[#9b866e]">(Toq {preview.touchAc})</span>
              </strong>
            </div>
            <div className="rounded-lg bg-[#1c140e] px-2.5 py-2">
              <span className="block text-[9px] uppercase text-[#9b866e]">Resistências</span>
              <strong className="text-xs text-[#f3e6d0]">
                F {formatSigned(preview.saves.fort)} · R {formatSigned(preview.saves.ref)} · V{" "}
                {formatSigned(preview.saves.will)}
              </strong>
            </div>
            <div className="rounded-lg bg-[#1c140e] px-2.5 py-2">
              <span className="block text-[9px] uppercase text-[#9b866e]">Inic / Desl</span>
              <strong className="text-xs text-[#f3e6d0]">
                {formatSigned(preview.initiative)} · {formatSpeed(preview.speed)}
              </strong>
            </div>
          </div>

          <p className="text-[#e6d7be]">
            <strong className="text-[#d4a054]">Em combate:</strong> {preview.weapon.name} (
            {formatSigned(preview.attack)}) · {preview.armor.name}
            {shieldId && shieldId !== "none" ? ` · ${getCatalogItem(shieldId)?.name}` : ""}
          </p>
          {archer &&
            !["longbow", "shortbow"].includes(getCatalogItem(weaponId)?.baseId ?? weaponId) && (
              <p className="text-amber-300/90">
                A ficha ainda está sem arco. Volte a Aparência para conferir a troca ou ajuste o
                equipamento.
              </p>
            )}
          <p className="text-[#b9a48a]">
            <strong className="text-[#d4a054]">Talentos:</strong>{" "}
            {feats.map((id) => FEATS.find((f) => f.id === id)?.name ?? id).join(", ") || "Nenhum"}
          </p>
          <p className="text-[#b9a48a]">
            <strong className="text-[#d4a054]">Miniatura 3D:</strong>{" "}
            {selectedToken?.label ?? tokenLabel(tokenId)}
          </p>
          <p className="text-[#9b866e]">
            {abilityMethod === "rolled-4d6"
              ? "Atributos: Rolagem clássica 4d6 (descarta menor)"
              : `Compra de pontos: ${pointBuyTier.label} · ${pointBuyBudget} pontos`}
          </p>
        </div>

        <TokenPreview
          classId={classId}
          spells={spells}
          tokenId={tokenId}
          weaponId={weaponId}
          shield={Boolean(shieldId && shieldId !== "none")}
        />
      </div>
    </div>
  );
}
