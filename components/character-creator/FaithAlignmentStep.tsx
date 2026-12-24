"use client";

import { useState } from "react";
import { CLERIC_CORE_DOMAINS, foldSearchText } from "@/lib/data/compendium/glossary";
import {
  DEITIES_CATALOG,
  DEITY_CAUSE_ID,
  clericDeityRaceError,
  domainAlignmentError,
  formatRaceListPt,
  getClericDomain,
  getDeity,
  isRecommendedDeityFor,
  matchesDeityQuery,
} from "@/lib/data/srd";
import { ALIGNMENTS, ALIGNMENT_LABEL } from "@/lib/game/labels";
import type { Alignment } from "@/lib/rules/types";

const ALIGNMENT_SUBTITLE: Record<Alignment, string> = {
  LB: "Cruzado · Honra",
  NB: "Benfeitor · Bondade",
  CB: "Rebelde · Liberdade",
  LN: "Juiz · Ordem",
  N: "Equilíbrio · Pragmático",
  CN: "Espírito Livre",
  LM: "Tirano · Disciplina",
  NM: "Egoísta · Implacável",
  CM: "Destruidor · Caos",
};

const FAVORED_ENEMIES = [
  ["humanoid", "Humanoide"],
  ["undead", "Morto-vivo"],
  ["animal", "Animal"],
  ["magical beast", "Besta mágica"],
  ["monstrous humanoid", "Humanoide monstruoso"],
  ["giant", "Gigante"],
  ["aberration", "Aberração"],
  ["dragon", "Dragão"],
  ["outsider", "Extraplanar"],
  ["construct", "Construto"],
  ["elemental", "Elemental"],
  ["plant", "Planta"],
  ["ooze", "Gosma"],
  ["vermin", "Verme"],
  ["fey", "Fada"],
] as const;

export function FaithAlignmentStep({
  raceId,
  classId,
  alignment,
  allowedAlignmentIds,
  deityId,
  domains,
  favoredEnemy,
  onAlignment,
  onDeity,
  onToggleDomain,
  onFavoredEnemy,
}: {
  raceId: string;
  classId: string;
  alignment: Alignment;
  allowedAlignmentIds: Set<Alignment>;
  deityId: string;
  domains: string[];
  favoredEnemy: string;
  onAlignment: (alignment: Alignment) => void;
  onDeity: (deityId: string) => void;
  onToggleDomain: (domainId: string) => void;
  onFavoredEnemy: (enemy: string) => void;
}) {
  const [deityQuery, setDeityQuery] = useState("");
  const [showAllDeities, setShowAllDeities] = useState(false);
  const [domainQuery, setDomainQuery] = useState("");

  const effectiveDeityId = deityId || undefined;
  const selectedDeity = getDeity(effectiveDeityId);
  const isCauseDeity = classId === "cleric" && deityId === DEITY_CAUSE_ID;

  const foldedDeityQuery = foldSearchText(deityQuery);
  const showingFullDeityCatalog = classId === "cleric" || showAllDeities || Boolean(foldedDeityQuery);
  const visibleDeities = DEITIES_CATALOG.filter((deity) => {
    if (foldedDeityQuery) return matchesDeityQuery(deity, deityQuery);
    if (showingFullDeityCatalog) return true;
    return isRecommendedDeityFor(deity, raceId, classId) || deity.id === deityId;
  });
  const showCauseOption =
    classId === "cleric" &&
    (!foldedDeityQuery ||
      foldSearchText("causa ideal filosofia sem divindade especifica livre").includes(foldedDeityQuery));

  const foldedDomainQuery = foldSearchText(domainQuery);
  const domainPool: readonly string[] = selectedDeity ? selectedDeity.domains : CLERIC_CORE_DOMAINS;
  const visibleDomains = domainPool
    .map((id) => getClericDomain(id))
    .filter((dom): dom is NonNullable<typeof dom> => {
      if (!dom) return false;
      if (!foldedDomainQuery) return true;
      const haystack = foldSearchText(
        `${dom.name} ${dom.shortName} ${dom.grantedPowerPt} ${dom.notePt ?? ""} ${dom.id}`,
      );
      return haystack.includes(foldedDomainQuery);
    });

  return (
    <div className="grid gap-6">
      {/* Divindade / Religião */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#d4a054]">
            Religião e divindade
          </h2>
          <span className="text-xs text-[#b9a48a]">
            {selectedDeity
              ? `${selectedDeity.name} (${selectedDeity.alignment})`
              : isCauseDeity
                ? "Causa ou Ideal"
                : classId === "cleric"
                  ? "Obrigatório para Clérigo"
                  : "Opcional · Sem religião"}
          </span>
        </div>
        <p className="mb-3 text-xs text-[#b9a48a]">
          {classId === "cleric"
            ? "Escolha a divindade patrona do Clérigo (define tendências permitidas a até 1 passo, arma predileta e os domínios disponíveis) ou opte por uma Causa/Ideal."
            : "Opcional. Escolha uma divindade do panteão D&D 3.5 para a fé do herói ou mantenha sem religião."}
        </p>

        {(selectedDeity || isCauseDeity) && (
          <div className="mb-3 rounded-xl border border-[#c45c26]/70 bg-[#2a1c14] px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-semibold text-[#f3e6d0]">
                  {selectedDeity
                    ? `${selectedDeity.name} — ${selectedDeity.titlePt}`
                    : "Causa ou Ideal (sem divindade específica)"}
                </span>
                {selectedDeity && (
                  <span className="ml-2 text-[#d4a054]">
                    {ALIGNMENT_LABEL[selectedDeity.alignment]} · Arma predileta:{" "}
                    {selectedDeity.favoredWeaponPt}
                  </span>
                )}
              </div>
              {classId !== "cleric" && (
                <button
                  type="button"
                  onClick={() => onDeity("")}
                  className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-0.5 text-[11px] text-[#d4a054] hover:border-[#d4a054]"
                >
                  Remover religião
                </button>
              )}
            </div>
            {selectedDeity?.clericNotePt && classId === "cleric" && (
              <p className="mt-1 text-[11px] text-[#efc383]">{selectedDeity.clericNotePt}</p>
            )}
          </div>
        )}

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input
            type="search"
            aria-label="Buscar divindade"
            placeholder="Buscar divindade, título, domínio ou arma (ex.: Pelor, Sol, Maça)..."
            value={deityQuery}
            onChange={(e) => setDeityQuery(e.target.value)}
            className="min-w-[12rem] flex-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm text-[#f3e6d0]"
          />
          {classId !== "cleric" && !foldedDeityQuery && (
            <button
              type="button"
              onClick={() => setShowAllDeities((value) => !value)}
              className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#d4a054] hover:border-[#d4a054]"
            >
              {showAllDeities ? "Mostrar recomendadas" : `Ver todas (${DEITIES_CATALOG.length})`}
            </button>
          )}
        </div>

        <div className="grid max-h-72 gap-2 overflow-auto pr-1 sm:grid-cols-2">
          {classId !== "cleric" && !foldedDeityQuery && (
            <button
              type="button"
              aria-pressed={!deityId}
              className={`rounded-xl border px-3 py-2.5 text-left ${
                !deityId
                  ? "border-[#c45c26] bg-[#2a1c14]"
                  : "border-[#3a2a1c] bg-[#140f0c] hover:border-[#d4a054]/60"
              }`}
              onClick={() => onDeity("")}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-[#f0e2c0]">Sem religião</span>
                {!deityId && (
                  <span className="rounded-full bg-[#c45c26] px-2 py-0.5 text-[10px] text-white">
                    escolhida
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[#b9a48a]">
                Personagem sem divindade patrona definida.
              </p>
            </button>
          )}
          {showCauseOption && (
            <button
              type="button"
              aria-pressed={isCauseDeity}
              className={`rounded-xl border px-3 py-2.5 text-left ${
                isCauseDeity
                  ? "border-[#c45c26] bg-[#2a1c14]"
                  : "border-[#3a2a1c] bg-[#140f0c] hover:border-[#d4a054]/60"
              }`}
              onClick={() => onDeity(DEITY_CAUSE_ID)}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-[#f0e2c0]">Causa ou Ideal</span>
                <span className="rounded-full border border-[#3a2a1c] bg-[#1a120e] px-2 py-0.5 text-[10px] text-[#d4a054]">
                  Sem divindade
                </span>
              </div>
              <p className="mt-1 text-xs text-[#b9a48a]">
                Qualquer tendência e quaisquer 2 domínios básicos compatíveis (PHB 3.5).
              </p>
            </button>
          )}
          {visibleDeities.map((deity) => {
            const selected = deityId === deity.id;
            const raceBlocked = classId === "cleric" ? clericDeityRaceError(deity, raceId) : null;
            const recommended = isRecommendedDeityFor(deity, raceId, classId);
            const domainList = deity.domains
              .map((id) => getClericDomain(id)?.shortName ?? id)
              .join(", ");
            return (
              <button
                key={deity.id}
                type="button"
                disabled={Boolean(raceBlocked)}
                title={raceBlocked ?? `${deity.name} (${ALIGNMENT_LABEL[deity.alignment]})`}
                aria-pressed={selected}
                className={`rounded-xl border px-3 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-45 ${
                  selected
                    ? "border-[#c45c26] bg-[#2a1c14]"
                    : "border-[#3a2a1c] bg-[#140f0c] hover:border-[#d4a054]/60"
                }`}
                onClick={() => onDeity(deity.id)}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-sm font-medium text-[#f0e2c0]">{deity.name}</span>
                  <div className="flex items-center gap-1">
                    <span className="rounded-full border border-[#3a2a1c] bg-[#1a120e] px-2 py-0.5 text-[10px] text-[#d4a054]">
                      {deity.alignment}
                    </span>
                    {recommended && !raceBlocked && (
                      <span className="rounded-full bg-[#362414] px-2 py-0.5 text-[10px] text-[#f5cf82]">
                        típico
                      </span>
                    )}
                    {selected && (
                      <span className="rounded-full bg-[#c45c26] px-2 py-0.5 text-[10px] text-white">
                        escolhida
                      </span>
                    )}
                  </div>
                </div>
                <p className="mt-0.5 text-[11px] text-[#d4a054]">
                  {deity.titlePt} · Arma: {deity.favoredWeaponPt}
                </p>
                <p className="mt-1 text-xs text-[#b9a48a]">{deity.summaryPt}</p>
                <p className="mt-1 text-[10px] text-[#9b866e]">Domínios: {domainList}</p>
                {raceBlocked && deity.clericRaceIds && (
                  <p className="mt-1 text-[10px] text-amber-300/90">
                    Clérigos: somente {formatRaceListPt(deity.clericRaceIds)}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Matriz 3×3 de Tendência */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#d4a054]">
            Tendência (Alinhamento)
          </h2>
          {classId === "cleric" && selectedDeity && (
            <span className="text-xs text-[#efc383]">
              Até 1 passo de {selectedDeity.name} ({selectedDeity.alignment})
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {ALIGNMENTS.map((item) => {
            const allowed = allowedAlignmentIds.has(item.id);
            const selected = alignment === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={!allowed}
                aria-pressed={selected}
                onClick={() => onAlignment(item.id)}
                className={`rounded-xl border px-2.5 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-30 ${
                  selected
                    ? "border-[#c45c26] bg-[#2a1c14] text-[#f3e6d0]"
                    : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]/60"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-[#f3e6d0]">{item.label}</span>
                  <span className="text-[10px] font-bold text-[#d4a054]">{item.id}</span>
                </div>
                <p className="mt-0.5 text-[10px] text-[#9b866e]">{ALIGNMENT_SUBTITLE[item.id]}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Domínios do Clérigo */}
      {classId === "cleric" && (
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#d4a054]">
              {selectedDeity ? `Domínios de ${selectedDeity.name}` : "Domínios do Clérigo"}
            </h2>
            <span className="text-xs text-[#b9a48a]">{domains.length} de 2 escolhidos</span>
          </div>
          {!deityId ? (
            <p className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-3 text-xs text-[#b9a48a]">
              Escolha acima uma divindade (ou Causa/Ideal) para liberar os domínios do Clérigo.
            </p>
          ) : (
            <>
              <p className="mb-3 text-xs text-[#b9a48a]">
                {selectedDeity ? (
                  <>
                    Escolha 2 domínios concedidos por{" "}
                    <strong className="text-[#f0e2c0]">{selectedDeity.name}</strong>. Arma
                    predileta: <strong className="text-[#f0e2c0]">{selectedDeity.favoredWeaponPt}</strong>.
                    {selectedDeity.id === "pelor" && (
                      <>
                        {" "}
                        Para seguir <strong className="text-[#f0e2c0]">Servo Radiante de Pelor</strong>,
                        inclua o <strong className="text-[#f0e2c0]">Domínio do Sol</strong> e tendência
                        Neutro e Bom.
                      </>
                    )}
                    {selectedDeity.domains.includes("domain:war") && (
                      <>
                        {" "}
                        O <strong className="text-[#f0e2c0]">Domínio da Guerra</strong> concede
                        proficiência e Foco em Arma com {selectedDeity.favoredWeaponPt}.
                      </>
                    )}
                  </>
                ) : (
                  <>
                    Escolha 2 domínios básicos compatíveis com{" "}
                    <strong className="text-[#f0e2c0]">{ALIGNMENT_LABEL[alignment]}</strong>.
                  </>
                )}
              </p>
              {domains.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {domains.map((domId) => {
                    const def = getClericDomain(domId);
                    return (
                      <button
                        key={domId}
                        type="button"
                        onClick={() => onToggleDomain(domId)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#c45c26] bg-[#2a1c14] px-2.5 py-1 text-xs text-[#f3e6d0]"
                      >
                        <span>{def?.name ?? domId}</span>
                        <span aria-hidden="true" className="text-[#d4a054]">×</span>
                      </button>
                    );
                  })}
                </div>
              )}
              <input
                type="search"
                aria-label="Buscar domínio de Clérigo"
                placeholder="Buscar domínio (ex.: Sol, Cura, Guerra, Conhecimento)..."
                value={domainQuery}
                onChange={(e) => setDomainQuery(e.target.value)}
                className="mb-3 w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-sm text-[#f3e6d0]"
              />
              <div className="grid max-h-64 gap-2 overflow-auto pr-1 sm:grid-cols-2">
                {visibleDomains.map((dom) => {
                  const selected = domains.includes(dom.id);
                  const alignBlocked = domainAlignmentError(dom.id, alignment);
                  const locked = Boolean(alignBlocked) || (!selected && domains.length >= 2);
                  return (
                    <button
                      key={dom.id}
                      type="button"
                      disabled={locked}
                      title={alignBlocked ?? dom.name}
                      aria-pressed={selected}
                      className={`rounded-xl border px-3 py-2.5 text-left disabled:opacity-40 ${
                        selected
                          ? "border-[#c45c26] bg-[#2a1c14]"
                          : "border-[#3a2a1c] bg-[#140f0c] hover:border-[#d4a054]/60"
                      }`}
                      onClick={() => onToggleDomain(dom.id)}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-[#f0e2c0]">{dom.name}</span>
                        {selected && (
                          <span className="rounded-full bg-[#c45c26] px-2 py-0.5 text-[10px] text-white">
                            escolhido
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[#b9a48a]">{dom.grantedPowerPt}</p>
                      {alignBlocked && (
                        <p className="mt-1 text-[10px] text-amber-300/90">{alignBlocked}</p>
                      )}
                      {!alignBlocked && dom.notePt && (
                        <p className="mt-1 text-[10px] text-[#d4a054]">{dom.notePt}</p>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Inimigo Predileto (Ranger) */}
      {classId === "ranger" && (
        <div>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider text-[#d4a054]">
            Inimigo Predileto
          </h2>
          <div className="grid gap-2 sm:grid-cols-3">
            {FAVORED_ENEMIES.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={favoredEnemy === id}
                className={`rounded-lg border px-2.5 py-2 text-xs transition ${
                  favoredEnemy === id
                    ? "border-[#c45c26] bg-[#2a1c14] text-[#f3e6d0]"
                    : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]/60"
                }`}
                onClick={() => onFavoredEnemy(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
