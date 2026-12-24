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
  requestedCopilotScopes: GmCopilotScope[];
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
        setSelectedScopes(res.requestedCopilotScopes);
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

          {/* Escopos */}
          <section className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-5 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#f0c36a]">
              1. Permissões solicitadas
            </h2>
            <div className="space-y-2.5">
              {context.availableScopes
                .filter((desc) =>
                  context.requestedCopilotScopes.includes(desc.scope),
                )
                .map((desc) => {
                  const checked = selectedScopes.includes(desc.scope);
                  return (
                    <label
                      key={desc.scope}
                      className="flex items-start gap-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3.5 text-xs"
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={checked}
                        onChange={(e) => {
                          setSelectedScopes((prev) =>
                            e.target.checked
                              ? [...prev, desc.scope]
                              : prev.filter((s) => s !== desc.scope),
                          );
                        }}
                      />
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#f3e6d0]">
                            {desc.label}
                          </span>
                          <code className="rounded bg-[#221812] px-1.5 py-0.5 text-[11px] text-[#f0c36a]">
                            {desc.scope}
                          </code>
                        </div>
                        <p className="text-[#b9a48a]">{desc.description}</p>
                      </div>
                    </label>
                  );
                })}
            </div>
            <p className="text-[11px] text-[#8f7c66]">
              Não concedido: publicar mapas, excluir dados, alterar permissões, criar convites,
              acessar seu e-mail pessoal ou agir em sessões ao vivo.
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
                      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                        checked
                          ? "border-[#c45c26] bg-[#261810]"
                          : "border-[#3a2a1c] bg-[#140f0c]"
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setSelectedCampaignIds((prev) =>
                              e.target.checked
                                ? [...prev, c.id]
                                : prev.filter((id) => id !== c.id),
                            );
                          }}
                        />
                        <span className="font-medium text-[#f3e6d0]">
                          {c.title}
                        </span>
                      </span>
                      <span className="text-xs text-[#b9a48a]">
                        {c.alreadyAuthorized ? "Já autorizada · " : ""}
                        {c.status}
                      </span>
                    </label>
                  );
                })}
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
