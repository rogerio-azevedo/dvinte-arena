"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import type {
  GmCopilotScope,
  GmCopilotScopeDescriptor,
} from "@/lib/game/gm-copilot/scopes";
import { gmFetch } from "./client-api";

interface ConsentContextResponse {
  client: {
    clientId: string;
    name: string;
    uri: string | null;
  };
  resource: string;
  rawRequestedScopes: string[];
  clientRequestedScopes?: string[];
  requestedCopilotScopes: GmCopilotScope[];
  previouslyConsentedScopes?: GmCopilotScope[];
  optionalAdditionalScopes?: GmCopilotScope[];
  existingOAuthConsentScopes?: GmCopilotScope[];
  hasExistingOAuthConsent?: boolean;
  availableScopes: GmCopilotScopeDescriptor[];
  gmCampaigns: Array<{
    id: string;
    title: string;
    status: string;
    alreadyAuthorized: boolean;
    existingScopes: GmCopilotScope[];
    existingExpiresAt: string | null;
  }>;
}

function dedupeCopilotScopes(scopes: readonly GmCopilotScope[]): GmCopilotScope[] {
  return Array.from(new Set(scopes));
}

function extractSignedOAuthQuery(searchParams: URLSearchParams): string | null {
  if (!searchParams.has("sig")) return null;
  const paramNames = searchParams.getAll("ba_param");
  if (paramNames.length === 0) return null;
  const allowed = new Set(paramNames);
  const signed = new URLSearchParams();
  for (const [key, value] of searchParams.entries()) {
    if (key === "sig" || key === "ba_param" || allowed.has(key)) {
      signed.append(key, value);
    }
  }
  return signed.toString();
}

export function CopilotConsentClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const signedOAuthQuery = useMemo(
    () => extractSignedOAuthQuery(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );

  const [context, setContext] = useState<ConsentContextResponse | null>(null);
  const [loading, setLoading] = useState(() => Boolean(signedOAuthQuery));
  const [error, setError] = useState<string | null>(() =>
    signedOAuthQuery
      ? null
      : "Parâmetros assinados de autorização OAuth ausentes. Inicie a conexão pelo cliente MCP.",
  );
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);

  // Nenhuma campanha selecionada automaticamente — escolha explícita do Mestre.
  const [selectedCampaignIds, setSelectedCampaignIds] = useState<string[]>([]);
  const [selectedScopes, setSelectedScopes] = useState<GmCopilotScope[]>([]);
  const [ttlDays, setTtlDays] = useState<number>(30);

  useEffect(() => {
    if (!signedOAuthQuery) return;

    let active = true;
    gmFetch<ConsentContextResponse>("/api/mesa/conexoes-ia/consent-context", {
      method: "POST",
      json: { oauthQuery: signedOAuthQuery },
    })
      .then((res) => {
        if (!active) return;
        setContext(res);
        // Pré-marca apenas os escopos pedidos pelo cliente e os já consentidos anteriormente
        // (preservados em reautorizações incrementais). Escopos adicionais opcionais nascem
        // estritamente DESMARCADOS para consentimento explícito do Mestre.
        setSelectedScopes(
          dedupeCopilotScopes([
            ...res.requestedCopilotScopes,
            ...(res.previouslyConsentedScopes ?? []),
          ]),
        );
        setSelectedCampaignIds([]);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível validar esta solicitação de autorização.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [signedOAuthQuery]);

  function toggleScope(scope: GmCopilotScope, checked: boolean) {
    setSelectedScopes((prev) =>
      checked
        ? dedupeCopilotScopes([...prev, scope])
        : prev.filter((s) => s !== scope),
    );
  }

  async function handleDeny() {
    if (!signedOAuthQuery || busy) return;
    setBusy("deny");
    setError(null);
    try {
      const res = await authClient.oauth2.consent({
        accept: false,
        oauth_query: signedOAuthQuery,
      });
      if (res.error) {
        setError(res.error.message ?? "Não foi possível recusar a autorização.");
        setBusy(null);
        return;
      }
      const targetUrl = (res.data as { url?: string } | null)?.url;
      if (targetUrl) {
        window.location.assign(targetUrl);
      } else {
        router.push("/mesa/conexoes-ia");
      }
    } catch {
      setError("Falha ao recusar autorização OAuth.");
      setBusy(null);
    }
  }

  async function handleApprove() {
    if (!signedOAuthQuery || !context || busy) return;
    if (selectedCampaignIds.length === 0) {
      setError("Selecione ao menos uma campanha para conceder acesso ao assistente.");
      return;
    }
    if (selectedScopes.length === 0) {
      setError("Selecione ao menos uma permissão.");
      return;
    }

    setBusy("approve");
    setError(null);
    try {
      // 1. Persiste grants granulares por campanha (com CSRF + sessão web)
      const grantRes = await gmFetch<{
        ok: true;
        acceptedScopeString: string;
      }>("/api/mesa/conexoes-ia/consent", {
        method: "POST",
        json: {
          oauthQuery: signedOAuthQuery,
          campaignIds: selectedCampaignIds,
          scopes: selectedScopes,
          ttlDays,
        },
      });

      // 2. Finaliza o consentimento OAuth 2.1 no Better Auth
      const oauthRes = await authClient.oauth2.consent({
        accept: true,
        scope: grantRes.acceptedScopeString,
        oauth_query: signedOAuthQuery,
      });

      if (oauthRes.error) {
        setError(
          oauthRes.error.message ?? "Falha ao concluir consentimento OAuth.",
        );
        setBusy(null);
        return;
      }

      const targetUrl = (oauthRes.data as { url?: string } | null)?.url;
      if (targetUrl) {
        window.location.assign(targetUrl);
      } else {
        router.push("/mesa/conexoes-ia");
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Falha ao autorizar o assistente.",
      );
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12 text-sm text-[#b9a48a]">
        Verificando cliente MCP e campanhas elegíveis...
      </main>
    );
  }

  const requestedDescriptors = context
    ? context.availableScopes.filter((desc) =>
        context.requestedCopilotScopes.includes(desc.scope),
      )
    : [];
  const previouslyConsentedList = context?.previouslyConsentedScopes ?? [];
  const previouslyConsentedDescriptors = context
    ? context.availableScopes.filter((desc) =>
        previouslyConsentedList.includes(desc.scope),
      )
    : [];
  const optionalAdditionalList = context?.optionalAdditionalScopes ?? [];
  const optionalAdditionalDescriptors = context
    ? context.availableScopes.filter((desc) =>
        optionalAdditionalList.includes(desc.scope),
      )
    : [];
  const existingConsentSet = new Set(context?.existingOAuthConsentScopes ?? []);
  const isIncrementalReauth = Boolean(
    context?.hasExistingOAuthConsent || previouslyConsentedDescriptors.length > 0,
  );

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <div className="space-y-2">
        <p className="text-xs uppercase tracking-[0.25em] text-[#c45c26]">
          Autorização OAuth 2.1 · Copiloto MCP
        </p>
        <h1 className="text-2xl font-semibold text-[#f3e6d0]">
          Autorizar assistente de IA no DVinte
        </h1>
        <p className="text-sm text-[#b9a48a]">
          Revise cuidadosamente o cliente, os escopos e escolha manualmente qual(is) campanha(s)
          este assistente poderá acessar. Você pode revogar tudo instantaneamente em{" "}
          <Link href="/mesa/conexoes-ia" className="text-[#d4a054] underline">
            /mesa/conexoes-ia
          </Link>
          .
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {context && (
        <>
          {/* Identificação do cliente */}
          <section className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-5 space-y-2">
            <p className="text-xs uppercase tracking-wider text-[#b9a48a]">
              Cliente verificado
            </p>
            <h2 className="text-lg font-semibold text-[#f3e6d0]">
              {context.client.name}
            </h2>
            <p className="break-all font-mono text-xs text-[#cbb89e]">
              client_id: {context.client.clientId}
            </p>
            <p className="break-all font-mono text-[11px] text-[#8f7c66]">
              recurso vinculado: {context.resource}
            </p>
          </section>

          {isIncrementalReauth && (
            <div className="rounded-xl border border-[#d4a054]/50 bg-[#241a10] px-4 py-3 text-xs text-[#f3e6d0]">
              <p className="font-semibold text-[#f0c36a]">
                Reautorização incremental de conexão ativa
              </p>
              <p className="mt-1 text-[#cbb89e]">
                As permissões que você já havia concedido a este assistente permanecem preservadas
                abaixo (você pode desmarcar qualquer uma). Apenas as campanhas selecionadas no
                passo 2 terão suas permissões atualizadas; as demais continuam inalteradas.
              </p>
            </div>
          )}

          {/* Escopos */}
          <section className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-5 space-y-4">
            <div className="space-y-2.5">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#f0c36a]">
                1. Permissões solicitadas
              </h2>
              {requestedDescriptors.map((desc) => {
                const checked = selectedScopes.includes(desc.scope);
                const isNewInReauth =
                  isIncrementalReauth && !existingConsentSet.has(desc.scope);
                return (
                  <label
                    key={desc.scope}
                    className="flex items-start gap-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3.5 text-xs"
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={checked}
                      onChange={(e) => toggleScope(desc.scope, e.target.checked)}
                    />
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#f3e6d0]">
                          {desc.label}
                        </span>
                        <code className="rounded bg-[#221812] px-1.5 py-0.5 text-[11px] text-[#f0c36a]">
                          {desc.scope}
                        </code>
                        {isNewInReauth && (
                          <span className="rounded-full border border-[#c45c26]/60 bg-[#c45c26]/15 px-2 py-0.5 text-[10px] font-medium text-[#f0c36a]">
                            Novo pedido
                          </span>
                        )}
                      </div>
                      <p className="text-[#b9a48a]">{desc.description}</p>
                    </div>
                  </label>
                );
              })}
            </div>

            {previouslyConsentedDescriptors.length > 0 && (
              <div className="space-y-2.5 border-t border-[#3a2a1c] pt-4">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                    Permissões anteriores preservadas
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[#b9a48a]">
                    Já autorizadas anteriormente para este assistente e mantidas nesta
                    reautorização para não perder acesso às ferramentas atuais.
                  </p>
                </div>
                {previouslyConsentedDescriptors.map((desc) => {
                  const checked = selectedScopes.includes(desc.scope);
                  return (
                    <label
                      key={desc.scope}
                      className="flex items-start gap-3 rounded-xl border border-emerald-900/50 bg-[#121612] p-3.5 text-xs"
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={checked}
                        onChange={(e) => toggleScope(desc.scope, e.target.checked)}
                      />
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#f3e6d0]">
                            {desc.label}
                          </span>
                          <code className="rounded bg-[#1a241b] px-1.5 py-0.5 text-[11px] text-emerald-200">
                            {desc.scope}
                          </code>
                          <span className="rounded-full border border-emerald-700/50 bg-emerald-950/60 px-2 py-0.5 text-[10px] text-emerald-200">
                            Já concedido
                          </span>
                        </div>
                        <p className="text-[#b9a48a]">{desc.description}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            {optionalAdditionalDescriptors.length > 0 && (
              <div className="space-y-2.5 border-t border-[#3a2a1c] pt-4">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#f0c36a]">
                    Permissões adicionais disponíveis no DVinte (opcionais — desmarcadas por padrão)
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[#b9a48a]">
                    O assistente não incluiu estes escopos no pedido inicial. Marque
                    explicitamente apenas se quiser conceder acesso agora (nada é concedido sem
                    sua marcação).
                  </p>
                </div>
                {optionalAdditionalDescriptors.map((desc) => {
                  const checked = selectedScopes.includes(desc.scope);
                  return (
                    <label
                      key={desc.scope}
                      className={`flex items-start gap-3 rounded-xl border p-3.5 text-xs transition ${
                        checked
                          ? "border-[#c45c26] bg-[#24160e]"
                          : "border-[#3a2a1c] bg-[#140f0c]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={checked}
                        onChange={(e) => toggleScope(desc.scope, e.target.checked)}
                      />
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[#f3e6d0]">
                            {desc.label}
                          </span>
                          <code className="rounded bg-[#221812] px-1.5 py-0.5 text-[11px] text-[#f0c36a]">
                            {desc.scope}
                          </code>
                          <span className="rounded-full border border-[#3a2a1c] bg-[#221812] px-2 py-0.5 text-[10px] text-[#cbb89e]">
                            Opcional
                          </span>
                        </div>
                        <p className="text-[#b9a48a]">{desc.description}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            <p className="text-[11px] text-[#8f7c66]">
              Não concedido: publicar mapas ou Atlas, revelar itens aos jogadores, excluir dados,
              alterar permissões, criar convites, acessar seu e-mail pessoal ou agir em sessões ao
              vivo.
            </p>
          </section>

          {/* Seleção explícita de campanhas */}
          <section className="rounded-2xl border border-[#d4a054]/40 bg-[#1a130e] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#f0c36a]">
                2. Escolha as campanhas (nenhuma marcada por padrão)
              </h2>
              <label className="flex items-center gap-2 text-xs text-[#b9a48a]">
                Validade:
                <select
                  value={ttlDays}
                  onChange={(e) => setTtlDays(Number(e.target.value))}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                >
                  <option value={7}>7 dias</option>
                  <option value={30}>30 dias</option>
                  <option value={90}>90 dias</option>
                </select>
              </label>
            </div>

            {context.gmCampaigns.length === 0 ? (
              <p className="text-xs text-amber-200">
                Você ainda não possui nenhuma campanha em que seja Mestre ativo. Crie uma
                campanha piloto em /mesa antes de autorizar o assistente.
              </p>
            ) : (
              <div className="space-y-2">
                {context.gmCampaigns.map((c) => {
                  const checked = selectedCampaignIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                        checked
                          ? "border-[#c45c26] bg-[#261810]"
                          : "border-[#3a2a1c] bg-[#140f0c]"
                      }`}
                    >
                      <span className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={checked}
                          onChange={(e) => {
                            setSelectedCampaignIds((prev) =>
                              e.target.checked
                                ? [...prev, c.id]
                                : prev.filter((id) => id !== c.id),
                            );
                          }}
                        />
                        <span className="space-y-0.5">
                          <span className="block font-medium text-[#f3e6d0]">
                            {c.title}
                          </span>
                          {c.alreadyAuthorized && c.existingScopes.length > 0 && (
                            <span className="block font-mono text-[11px] text-[#b9a48a]">
                              Escopos atuais ({c.existingScopes.length}):{" "}
                              {c.existingScopes.join(", ")}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="text-xs text-[#b9a48a]">
                        {c.alreadyAuthorized ? "Já autorizada · " : ""}
                        {c.status}
                      </span>
                    </label>
                  );
                })}
                <p className="text-[11px] text-[#8f7c66]">
                  Campanhas não marcadas não recebem acesso e mantêm suas autorizações atuais sem
                  ampliação.
                </p>
              </div>
            )}
          </section>

          {/* Ações */}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleDeny()}
              className="rounded-xl border border-[#3a2a1c] px-5 py-2.5 text-sm text-[#cbb89e] hover:border-[#b9a48a] disabled:opacity-40"
            >
              {busy === "deny" ? "Recusando..." : "Recusar"}
            </button>
            <button
              type="button"
              disabled={
                busy !== null ||
                selectedCampaignIds.length === 0 ||
                selectedScopes.length === 0
              }
              onClick={() => void handleApprove()}
              className="rounded-xl bg-[#c45c26] px-5 py-2.5 text-sm font-medium text-white shadow hover:bg-[#d9692f] disabled:opacity-40"
            >
              {busy === "approve"
                ? "Autorizando..."
                : `Autorizar (${selectedCampaignIds.length} campanha${selectedCampaignIds.length === 1 ? "" : "s"})`}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
