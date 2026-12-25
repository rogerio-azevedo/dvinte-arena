"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  HeroBindingMutationReceipt,
  TargetedBindingInvitePreviewResponse,
} from "@/lib/game/gm-campaign/hero-binding";
import { formatCp } from "@/lib/game/shop";
import { GmApiClientError, gmFetch, newIdempotencyKey } from "./client-api";
import { safeRaceName } from "./RosterHeroDetailDrawer";

export function HeroBindingInviteAcceptClient({ token }: { token: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<TargetedBindingInvitePreviewResponse | null>(null);
  const [needsAuth, setNeedsAuth] = useState(false);
  const [loading, setLoading] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptedReceipt, setAcceptedReceipt] = useState<HeroBindingMutationReceipt | null>(null);
  const [idempotencyKey] = useState(() => newIdempotencyKey("hbind"));

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      setNeedsAuth(false);
      try {
        const res = await gmFetch<TargetedBindingInvitePreviewResponse>(
          `/api/mesa/vincular/${encodeURIComponent(token)}`,
        );
        if (!active) return;
        setPreview(res);
      } catch (err) {
        if (!active) return;
        if (err instanceof GmApiClientError && err.status === 401) {
          setNeedsAuth(true);
        } else {
          setError(
            err instanceof Error
              ? err.message
              : "Não foi possível validar este convite de vinculação.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  async function handleConfirmAccept(e: React.FormEvent) {
    e.preventDefault();
    if (!preview || !preview.valid || preview.alreadyAccepted || !preview.canAccept || !confirmed) {
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const receipt = await gmFetch<HeroBindingMutationReceipt>(
        `/api/mesa/vincular/${encodeURIComponent(token)}`,
        {
          method: "POST",
          json: {
            expectedRosterRevision: preview.expectedRosterRevision,
            expectedActiveHeroId: preview.expectedActiveHeroId,
            confirmAccept: true,
            idempotencyKey,
          },
        },
      );
      setAcceptedReceipt(receipt);
      router.push(`/mesa/${receipt.campaignId}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível concluir a vinculação da ficha.",
      );
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12 text-sm text-[#b9a48a]">
        Verificando convite de vinculação...
      </main>
    );
  }

  if (needsAuth) {
    const nextUrl = `/mesa/vincular/${encodeURIComponent(token)}`;
    return (
      <main className="mx-auto max-w-xl px-4 py-12">
        <div className="space-y-4 rounded-2xl border border-[#d4a054]/50 bg-[#221812] p-6">
          <h1 className="text-xl font-semibold text-[#f3e6d0]">
            Entre na sua conta para continuar
          </h1>
          <p className="text-sm text-[#b9a48a]">
            Este link de vinculação é pessoal e exige autenticação na conta de jogador destinatária.
          </p>
          <Link
            href={`/entrar?next=${encodeURIComponent(nextUrl)}`}
            className="inline-flex rounded-xl bg-[#c45c26] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d9692f]"
          >
            Entrar na conta
          </Link>
        </div>
      </main>
    );
  }

  if (acceptedReceipt) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12">
        <div className="space-y-4 rounded-2xl border border-emerald-700/60 bg-[#221812] p-6">
          <p className="text-xs uppercase tracking-[0.2em] text-emerald-300">
            Vinculação confirmada
          </p>
          <h1 className="text-xl font-semibold text-[#f3e6d0]">
            {acceptedReceipt.newHeroName} agora é sua ficha ativa na campanha
          </h1>
          <p className="text-sm text-[#b9a48a]">
            {acceptedReceipt.previousHeroName
              ? `${acceptedReceipt.previousHeroName} saiu apenas do elenco ativo desta campanha; sua ficha global e outras campanhas permanecem intactas.`
              : "Sua ficha foi vinculada à sua participação ativa nesta campanha."}
          </p>
          <Link
            href={`/mesa/${acceptedReceipt.campaignId}`}
            className="inline-flex rounded-xl bg-[#c45c26] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d9692f]"
          >
            Abrir campanha
          </Link>
        </div>
      </main>
    );
  }

  if (!preview || !preview.valid) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12">
        <div className="space-y-4 rounded-2xl border border-red-800/50 bg-[#221812] p-6">
          <h1 className="text-xl font-semibold text-[#f3e6d0]">
            Convite de vinculação indisponível
          </h1>
          <p className="text-sm text-[#b9a48a]">
            {error ??
              preview?.message ??
              "Este convite é inválido, expirou, foi revogado ou não pertence à sua conta."}
          </p>
          <Link
            href="/mesa"
            className="inline-flex rounded-lg bg-[#3a2a1c] px-4 py-2 text-sm text-[#f3e6d0] hover:bg-[#4e3824]"
          >
            Ir para minhas campanhas
          </Link>
        </div>
      </main>
    );
  }

  if (preview.alreadyAccepted) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12">
        <div className="space-y-4 rounded-2xl border border-emerald-700/50 bg-[#221812] p-6">
          <p className="text-xs uppercase tracking-[0.2em] text-emerald-300">Já confirmado</p>
          <h1 className="text-xl font-semibold text-[#f3e6d0]">{preview.campaignTitle}</h1>
          <p className="text-sm text-[#b9a48a]">
            Este convite de vinculação já foi aceito
            {preview.heroName ? ` para a ficha ${preview.heroName}` : ""}.
          </p>
          <Link
            href={`/mesa/${preview.campaignId}`}
            className="inline-flex rounded-xl bg-[#c45c26] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#d9692f]"
          >
            Voltar para a campanha
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 py-8 sm:py-10">
      <div className="space-y-5 rounded-2xl border border-[#d4a054]/50 bg-[#221812] p-5 sm:p-6">
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-[0.2em] text-[#d4a054]">
            Convite direcionado de vinculação
          </p>
          <h1 className="text-2xl font-semibold text-[#f3e6d0]">{preview.campaignTitle}</h1>
          <p className="text-xs text-[#b9a48a]">
            Destinado exclusivamente ao membro ativo{" "}
            <strong className="text-[#f0c36a]">{preview.memberAlias}</strong> · Válido até{" "}
            {new Date(preview.expiresAt).toLocaleString("pt-BR")}
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200">
            {error}
          </div>
        )}

        {preview.blockers.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-amber-700/60 bg-amber-950/40 p-3.5 text-xs text-amber-200">
            <p className="font-semibold">Ação temporariamente bloqueada:</p>
            <ul className="list-disc space-y-1 pl-4">
              {preview.blockers.map((b) => (
                <li key={b.code}>{b.message}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <section className="space-y-2 rounded-xl border border-emerald-800/50 bg-[#17110d] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              Nova ficha proposta
            </p>
            <h2 className="text-base font-semibold text-[#f3e6d0]">
              {preview.targetRoster.name}
            </h2>
            <p className="text-xs text-[#d6c3a9]">
              {safeRaceName(preview.targetRoster.raceId)} · {preview.targetRoster.classSummary}
            </p>
            <div className="flex flex-wrap gap-2 text-[11px] text-[#b9a48a]">
              <span className="rounded bg-[#261c14] px-2 py-0.5 tabular-nums">
                PV {preview.targetRoster.currentHp}/{preview.targetRoster.maxHp}
              </span>
              <span className="rounded bg-[#261c14] px-2 py-0.5 tabular-nums">
                XP {preview.targetRoster.xp.toLocaleString("pt-BR")}
              </span>
              {preview.targetRoster.goldCp > 0 && (
                <span className="rounded bg-[#261c14] px-2 py-0.5 tabular-nums">
                  {formatCp(preview.targetRoster.goldCp)}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#8f7b65]">{preview.targetRoster.originLabel}</p>
            {preview.targetRoster.publicSummary && (
              <p className="text-xs text-[#b9a48a]">{preview.targetRoster.publicSummary}</p>
            )}
            {preview.targetRoster.artifacts.length > 0 && (
              <p className="text-[11px] text-[#f0c36a]">
                Artefatos da ficha:{" "}
                {preview.targetRoster.artifacts.map((a) => a.name).join(", ")}
              </p>
            )}
          </section>

          <section className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#17110d] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#d4a054]">
              Efeito na sua ficha atual
            </p>
            {preview.currentHero ? (
              <>
                <h2 className="text-base font-semibold text-[#f3e6d0]">
                  {preview.currentHero.name}
                </h2>
                <p className="text-xs text-[#d6c3a9]">
                  {preview.currentHero.classSummary} · PV {preview.currentHero.currentHp}/
                  {preview.currentHero.maxHp}
                </p>
                <p className="text-xs text-[#b9a48a]">
                  Sairá apenas do elenco ativo de <strong>{preview.campaignTitle}</strong>.
                  {preview.preservePreviousHeroAsRoster
                    ? " Uma cópia arquivada recuperável será mantida pelo Mestre."
                    : " O histórico de sessões anteriores permanece preservado."}
                </p>
              </>
            ) : (
              <p className="text-xs text-[#b9a48a]">
                Você está ativo nesta campanha sem ficha vinculada no momento.{" "}
                <strong>{preview.targetRoster.name}</strong> passará a ser seu herói ativo na mesa.
              </p>
            )}
          </section>
        </div>

        <section className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3.5 text-xs text-[#b9a48a]">
          <p className="font-semibold text-[#f0c36a]">Garantias de preservação</p>
          <ul className="list-disc space-y-1 pl-4">
            {preview.guarantees.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </section>

        <form onSubmit={handleConfirmAccept} className="space-y-4">
          <label className="flex items-start gap-2.5 text-xs text-[#e6d7be]">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={!preview.canAccept || submitting}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 accent-[#c45c26]"
            />
            <span>
              Confirmo que desejo vincular <strong>{preview.targetRoster.name}</strong> à minha
              participação em <strong>{preview.campaignTitle}</strong>
              {preview.currentHero
                ? `, substituindo ${preview.currentHero.name} no elenco ativo desta campanha`
                : ""}
              .
            </span>
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={!preview.canAccept || !confirmed || submitting}
              className="flex-1 rounded-xl bg-[#c45c26] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
            >
              {submitting ? "Vinculando ficha..." : "Confirmar vinculação da ficha"}
            </button>
            <Link
              href={`/mesa/${preview.campaignId}`}
              className="inline-flex items-center justify-center rounded-xl border border-[#3a2a1c] px-4 py-3 text-xs font-medium text-[#b9a48a] hover:text-[#f3e6d0]"
            >
              Voltar
            </Link>
          </div>
        </form>
      </div>
    </main>
  );
}
