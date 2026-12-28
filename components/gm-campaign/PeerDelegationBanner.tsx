"use client";

import {
  PEER_DELEGATION_SCOPE_LABELS,
  type PublicPeerDelegationInviteView,
  type PublicPeerDelegationLeaseView,
} from "@/lib/game/gm-campaign/peer-delegation";
import { formatAllowedResourcesSummary } from "./PeerDelegationActorSelector";

export interface PeerDelegationBannerProps {
  viewerUserId: string;
  viewerRole: "gm" | "player";
  pendingIncomingInvites: readonly PublicPeerDelegationInviteView[];
  pendingOutgoingInvites: readonly PublicPeerDelegationInviteView[];
  activePeerLeases: readonly PublicPeerDelegationLeaseView[];
  busy?: boolean;
  onAcceptInvite?: (inviteId: string) => void | Promise<void>;
  onDeclineInvite?: (inviteId: string) => void | Promise<void>;
  onCancelInvite?: (inviteId: string) => void | Promise<void>;
  onReclaimDelegation?: (leaseId: string) => void | Promise<void>;
  onReturnDelegation?: (leaseId: string) => void | Promise<void>;
  onRevokeDelegation?: (leaseId: string) => void | Promise<void>;
}

/**
 * Faixa de convites pendentes e delegações voluntárias ativas para os três papéis:
 * - Colega destinatário: Aceitar / Recusar convite; Devolver controle quando ativo.
 * - Dono: Cancelar convite pendente; Retomar controle (destacando que sua aba pode ficar aberta).
 * - Mestre: Visibilidade das delegações voluntárias da Mesa com botão Encerrar delegação.
 */
export function PeerDelegationBanner({
  viewerUserId,
  viewerRole,
  pendingIncomingInvites,
  pendingOutgoingInvites,
  activePeerLeases,
  busy = false,
  onAcceptInvite,
  onDeclineInvite,
  onCancelInvite,
  onReclaimDelegation,
  onReturnDelegation,
  onRevokeDelegation,
}: PeerDelegationBannerProps) {
  const myOwnedActiveLeases = activePeerLeases.filter(
    (l) => l.ownerUserId === viewerUserId,
  );
  const myReceivedActiveLeases = activePeerLeases.filter(
    (l) => l.recipientUserId === viewerUserId && l.ownerUserId !== viewerUserId,
  );
  const gmVisibleLeases = viewerRole === "gm" ? activePeerLeases : [];

  const hasContent =
    pendingIncomingInvites.length > 0 ||
    pendingOutgoingInvites.length > 0 ||
    myOwnedActiveLeases.length > 0 ||
    myReceivedActiveLeases.length > 0 ||
    gmVisibleLeases.length > 0;

  if (!hasContent) return null;

  return (
    <div
      data-testid="peer-delegation-banner"
      className="space-y-2 text-xs text-[#f3e6d0]"
    >
      {/* 1) Convites recebidos (destinatário autenticado) */}
      {pendingIncomingInvites.map((invite) => {
        const extras = formatAllowedResourcesSummary(invite.allowedResources);
        return (
          <div
            key={invite.id}
            role="region"
            aria-label={`Convite de delegação de ${invite.heroName}`}
            data-testid={`peer-incoming-invite-${invite.id}`}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/70 bg-sky-950/40 px-3 py-2.5"
          >
            <div className="space-y-0.5">
              <p className="font-semibold text-sky-200">
                Convite de delegação voluntária · {invite.heroName}
              </p>
              <p className="text-[11px] text-[#d6c3a9]">
                <strong>{invite.ownerAlias}</strong> convidou você para comandar{" "}
                <strong>{invite.heroName}</strong> (
                {PEER_DELEGATION_SCOPE_LABELS[invite.scopeKind]} ·{" "}
                {extras.length > 0
                  ? `Extras: ${extras.join(", ")}`
                  : "Recursos conservadores"}
                ).
                {invite.note ? ` "${invite.note}"` : ""}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={busy}
                data-testid={`peer-decline-invite-${invite.id}`}
                onClick={() => void onDeclineInvite?.(invite.id)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-[11px] text-[#b9a48a] hover:text-white disabled:opacity-50"
              >
                Recusar
              </button>
              <button
                type="button"
                disabled={busy}
                data-testid={`peer-accept-invite-${invite.id}`}
                onClick={() => void onAcceptInvite?.(invite.id)}
                className="rounded-lg bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
              >
                Aceitar delegação
              </button>
            </div>
          </div>
        );
      })}

      {/* 2) Convites enviados pelo dono aguardando aceite */}
      {pendingOutgoingInvites.map((invite) => (
        <div
          key={invite.id}
          data-testid={`peer-outgoing-invite-${invite.id}`}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d4a054]/50 bg-[#241910] px-3 py-2"
        >
          <p className="text-[11px] text-[#e6d7be]">
            Convite pendente: aguardando <strong>{invite.recipientAlias}</strong> aceitar
            a delegação de <strong>{invite.heroName}</strong> (
            {PEER_DELEGATION_SCOPE_LABELS[invite.scopeKind]}).
          </p>
          <button
            type="button"
            disabled={busy}
            data-testid={`peer-cancel-invite-${invite.id}`}
            onClick={() => void onCancelInvite?.(invite.id)}
            className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-[11px] text-[#b9a48a] hover:text-white disabled:opacity-50"
          >
            Cancelar convite
          </button>
        </div>
      ))}

      {/* 3) Delegação ativa — visão do DONO (aba pode ficar aberta!) */}
      {myOwnedActiveLeases.map((lease) => (
        <div
          key={lease.id}
          data-testid={`peer-owner-active-lease-${lease.id}`}
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/70 bg-amber-950/35 px-3 py-2.5"
        >
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full border border-sky-500/60 bg-sky-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200">
                Delegação voluntária
              </span>
              <span className="font-semibold text-amber-200">
                {lease.heroName} sob comando de {lease.recipientAlias}
              </span>
            </div>
            <p className="text-[11px] text-[#d6c3a9]">
              Sua aba pode permanecer aberta enquanto {lease.recipientAlias} joga (
              {PEER_DELEGATION_SCOPE_LABELS[lease.scopeKind]}). Clique em{" "}
              <strong>Retomar controle</strong> quando quiser assumir de volta.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            data-testid={`peer-reclaim-lease-${lease.id}`}
            onClick={() => void onReclaimDelegation?.(lease.id)}
            className="shrink-0 rounded-lg bg-[#c45c26] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
          >
            Retomar controle
          </button>
        </div>
      ))}

      {/* 4) Delegação ativa — visão do COLEGA */}
      {myReceivedActiveLeases.map((lease) => {
        const extras = formatAllowedResourcesSummary(lease.allowedResources);
        return (
          <div
            key={lease.id}
            data-testid={`peer-delegate-active-lease-${lease.id}`}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-600/60 bg-emerald-950/30 px-3 py-2"
          >
            <div className="space-y-0.5">
              <p className="font-semibold text-emerald-200">
                Comandando {lease.heroName} (delegação voluntária de {lease.ownerAlias})
              </p>
              <p className="text-[11px] text-[#d6c3a9]">
                Escopo: {PEER_DELEGATION_SCOPE_LABELS[lease.scopeKind]} ·{" "}
                {extras.length > 0
                  ? `Extras liberados: ${extras.join(", ")}`
                  : "Somente ações básicas (sem gastar recursos extras)"}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              data-testid={`peer-return-lease-${lease.id}`}
              onClick={() => void onReturnDelegation?.(lease.id)}
              className="shrink-0 rounded-lg border border-emerald-500/60 bg-emerald-950/60 px-3 py-1.5 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-900/70 disabled:opacity-50"
            >
              Devolver controle
            </button>
          </div>
        );
      })}

      {/* 5) Visibilidade e revogação pelo MESTRE */}
      {gmVisibleLeases.map((lease) => {
        const extras = formatAllowedResourcesSummary(lease.allowedResources);
        return (
          <div
            key={lease.id}
            data-testid={`peer-gm-active-lease-${lease.id}`}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-600/50 bg-[#1a1510] px-3 py-2"
          >
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full border border-sky-500/60 bg-sky-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200">
                  Delegação voluntária
                </span>
                <span className="font-semibold text-[#f0c36a]">
                  {lease.heroName}: {lease.ownerAlias} → {lease.recipientAlias}
                </span>
              </div>
              <p className="text-[11px] text-[#b9a48a]">
                {PEER_DELEGATION_SCOPE_LABELS[lease.scopeKind]} ·{" "}
                {extras.length > 0
                  ? `Extras: ${extras.join(", ")}`
                  : "Recursos conservadores"}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              data-testid={`peer-gm-revoke-lease-${lease.id}`}
              onClick={() => void onRevokeDelegation?.(lease.id)}
              className="shrink-0 rounded-lg border border-rose-600/70 bg-rose-950/50 px-3 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-900/60 disabled:opacity-50"
            >
              Encerrar delegação
            </button>
          </div>
        );
      })}
    </div>
  );
}
