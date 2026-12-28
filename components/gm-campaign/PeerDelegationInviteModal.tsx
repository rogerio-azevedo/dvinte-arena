"use client";

import { useState } from "react";
import {
  DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  PC_RESOURCE_LABELS,
  type GmPcResourcePermissions,
} from "@/lib/game/gm-campaign/pc-control";
import {
  DEFAULT_PEER_DELEGATION_TTL_MINUTES,
  DEFAULT_PEER_INVITE_TTL_MINUTES,
  MAX_PEER_DELEGATION_TTL_MINUTES,
  MAX_PEER_INVITE_TTL_MINUTES,
  PEER_DELEGATION_SCOPE_LABELS,
  type PeerDelegationScopeKind,
} from "@/lib/game/gm-campaign/peer-delegation";

export interface PeerDelegationCandidateMember {
  userId: string;
  alias: string;
  role: "gm" | "player";
  heroName?: string | null;
  online?: boolean;
}

export interface PeerDelegationInviteModalProps {
  heroId: string;
  heroName: string;
  ownerUserId: string;
  members: readonly PeerDelegationCandidateMember[];
  inActiveCombat: boolean;
  busy?: boolean;
  onSubmit: (payload: {
    gmHeroId: string;
    recipientUserId: string;
    scopeKind: PeerDelegationScopeKind;
    maxRoundsCount?: number;
    ttlMinutes: number;
    inviteTtlMinutes: number;
    allowedResources: GmPcResourcePermissions;
    note?: string;
  }) => Promise<void>;
  onClose: () => void;
}

export function PeerDelegationInviteModal({
  heroId,
  heroName,
  ownerUserId,
  members,
  inActiveCombat,
  busy = false,
  onSubmit,
  onClose,
}: PeerDelegationInviteModalProps) {
  const eligibleColleagues = members.filter(
    (m) => m.role === "player" && m.userId !== ownerUserId,
  );

  const [recipientUserId, setRecipientUserId] = useState<string>(
    eligibleColleagues[0]?.userId ?? "",
  );
  const [scopeKind, setScopeKind] = useState<PeerDelegationScopeKind>(
    inActiveCombat ? "until_encounter_end" : "until_reclaimed",
  );
  const [maxRoundsCount, setMaxRoundsCount] = useState(2);
  const [ttlMinutes, setTtlMinutes] = useState(DEFAULT_PEER_DELEGATION_TTL_MINUTES);
  const [inviteTtlMinutes, setInviteTtlMinutes] = useState(
    DEFAULT_PEER_INVITE_TTL_MINUTES,
  );
  const [resources, setResources] = useState<GmPcResourcePermissions>({
    ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  });
  const [note, setNote] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!recipientUserId) {
      setLocalError("Selecione um colega da Mesa para receber a delegação.");
      return;
    }
    if (
      !inActiveCombat &&
      (scopeKind === "single_turn" || scopeKind === "max_rounds")
    ) {
      setLocalError("Escopos por turno ou rodadas exigem um combate ativo.");
      return;
    }
    setLocalError(null);
    try {
      await onSubmit({
        gmHeroId: heroId,
        recipientUserId,
        scopeKind,
        ...(scopeKind === "max_rounds" ? { maxRoundsCount } : {}),
        ttlMinutes,
        inviteTtlMinutes,
        allowedResources: resources,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : "Não foi possível enviar o convite de delegação.",
      );
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3"
      role="dialog"
      aria-modal="true"
      aria-label={`Delegar ${heroName} temporariamente a um colega`}
      data-testid="peer-delegation-invite-modal"
    >
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#d4a054]/60 bg-[#1a120e] p-5 text-xs text-[#f3e6d0] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#3a2a1c] pb-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">
              Delegação Voluntária · Entre Colegas
            </p>
            <h3 className="mt-0.5 text-base font-semibold text-[#f0c36a]">
              Delegar {heroName}
            </h3>
            <p className="mt-0.5 text-[11px] text-[#b9a48a]">
              O colega precisa aceitar o convite antes de comandar seu personagem.
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar modal de delegação"
            onClick={onClose}
            className="rounded-lg border border-[#3a2a1c] px-2 py-1 text-xs text-[#b9a48a] hover:text-white"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Colega destinatário */}
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-[#d4a054]">Colega da Mesa *</span>
            {eligibleColleagues.length === 0 ? (
              <p className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[11px] text-[#b9a48a]">
                Nenhum outro jogador ativo disponível nesta campanha.
              </p>
            ) : (
              <select
                aria-label="Colega da Mesa"
                data-testid="peer-invite-recipient-select"
                value={recipientUserId}
                onChange={(e) => setRecipientUserId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
              >
                {eligibleColleagues.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.alias}
                    {member.heroName ? ` (${member.heroName})` : ""}
                    {member.online === false ? " · offline" : " · online"}
                  </option>
                ))}
              </select>
            )}
          </label>

          {/* Escopo e prazos */}
          <div className="space-y-2">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[#d4a054]">Duração / Escopo</span>
              <select
                aria-label="Duração da delegação"
                data-testid="peer-invite-scope-select"
                value={scopeKind}
                onChange={(e) =>
                  setScopeKind(e.target.value as PeerDelegationScopeKind)
                }
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
              >
                {(
                  Object.keys(PEER_DELEGATION_SCOPE_LABELS) as PeerDelegationScopeKind[]
                ).map((sk) => {
                  const needsCombat = sk === "single_turn" || sk === "max_rounds";
                  return (
                    <option
                      key={sk}
                      value={sk}
                      disabled={needsCombat && !inActiveCombat}
                    >
                      {PEER_DELEGATION_SCOPE_LABELS[sk]}
                      {needsCombat && !inActiveCombat ? " (somente em combate)" : ""}
                    </option>
                  );
                })}
              </select>
            </label>

            {scopeKind === "max_rounds" && (
              <label className="flex items-center gap-2 text-[11px] text-[#d6c3a9]">
                <span>Número de rodadas (1–10):</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={maxRoundsCount}
                  onChange={(e) =>
                    setMaxRoundsCount(
                      Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                    )
                  }
                  className="w-16 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                />
              </label>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[11px] text-[#d6c3a9]">
                <span>Prazo máximo (min)</span>
                <input
                  type="number"
                  min={5}
                  max={MAX_PEER_DELEGATION_TTL_MINUTES}
                  value={ttlMinutes}
                  onChange={(e) =>
                    setTtlMinutes(
                      Math.max(
                        5,
                        Math.min(
                          MAX_PEER_DELEGATION_TTL_MINUTES,
                          Number(e.target.value) || DEFAULT_PEER_DELEGATION_TTL_MINUTES,
                        ),
                      ),
                    )
                  }
                  className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-[#d6c3a9]">
                <span>Validade do convite (min)</span>
                <input
                  type="number"
                  min={1}
                  max={MAX_PEER_INVITE_TTL_MINUTES}
                  value={inviteTtlMinutes}
                  onChange={(e) =>
                    setInviteTtlMinutes(
                      Math.max(
                        1,
                        Math.min(
                          MAX_PEER_INVITE_TTL_MINUTES,
                          Number(e.target.value) || DEFAULT_PEER_INVITE_TTL_MINUTES,
                        ),
                      ),
                    )
                  }
                  className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                />
              </label>
            </div>
          </div>

          {/* Recursos permitidos */}
          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
            <p className="font-semibold text-[#f0c36a]">Recursos permitidos</p>
            <p className="text-[11px] text-[#b9a48a]">
              <strong>Sempre incluído:</strong> movimento, ataques básicos, defesa, manobras
              sem consumo, reações e rolagens de combate. Os recursos abaixo exigem sua
              autorização explícita:
            </p>
            <div className="space-y-1.5 border-t border-[#2b1f16] pt-2">
              {(
                [
                  ["allowSpellSlots", "spell_slots"],
                  ["allowConsumables", "consumables"],
                  ["allowDailyAbilities", "daily_abilities"],
                  ["allowArtifactPowers", "artifact_powers"],
                ] as const
              ).map(([field, resKey]) => (
                <label
                  key={field}
                  className="flex items-center gap-2 text-[11px] text-[#e6d7be]"
                >
                  <input
                    type="checkbox"
                    data-testid={`peer-invite-resource-${resKey}`}
                    checked={resources[field]}
                    onChange={(e) =>
                      setResources((prev) => ({ ...prev, [field]: e.target.checked }))
                    }
                    className="accent-[#c45c26]"
                  />
                  <span>{PC_RESOURCE_LABELS[resKey]}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Recado opcional */}
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-[#d4a054]">Recado opcional</span>
            <input
              maxLength={240}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex.: Vou atender a porta por 10 min, pode manter a linha de frente"
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
            />
          </label>

          {/* Aviso de delegação voluntária (diferente da ausência) */}
          <div className="space-y-1 rounded-xl border border-sky-800/50 bg-sky-950/25 p-2.5 text-[11px] text-sky-100">
            <p>
              <strong>Delegação voluntária (sua aba pode ficar aberta):</strong> diferente
              da cobertura por ausência, permanecer online não cancela esta transferência.
              Clique em <strong>Retomar controle</strong> quando quiser assumir de volta.
            </p>
            <p className="text-[10px] text-[#b9a48a]">
              A titularidade do personagem continua sua. Edição de ficha, loja, transferências,
              notas privadas e subdelegação ficam bloqueadas.
            </p>
          </div>

          {localError && (
            <p
              role="alert"
              className="rounded-lg border border-red-700/60 bg-red-950/40 px-3 py-2 text-[11px] text-red-200"
            >
              {localError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#3a2a1c] px-3.5 py-2 text-xs text-[#b9a48a] hover:text-white"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy || eligibleColleagues.length === 0}
              data-testid="peer-invite-submit"
              className="rounded-lg bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
            >
              {busy ? "Enviando convite..." : "Enviar convite de delegação"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
