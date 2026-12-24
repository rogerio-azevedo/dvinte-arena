"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type {
  GmCopilotScope,
  GmCopilotScopeDescriptor,
} from "@/lib/game/gm-copilot/scopes";
import { gmFetch } from "./client-api";

interface GrantView {
  id: string;
  clientId: string;
  clientName: string;
  campaignId: string;
  campaignTitle: string;
  scopes: GmCopilotScope[];
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  active: boolean;
}

interface ConnectionSummary {
  clientId: string;
  clientName: string;
  clientUri: string | null;
  hasActiveOAuthConsent: boolean;
  oauthConsentScopes: string[];
  grants: GrantView[];
}

interface GmCampaignChoice {
  id: string;
  title: string;
  status: string;
  updatedAt: string;
}

interface ConnectionsResponse {
  mcpEnabled: boolean;
  mcpAllowed: boolean;
  resourceUrl: string;
  connections: ConnectionSummary[];
  gmCampaigns: GmCampaignChoice[];
  availableScopes: GmCopilotScopeDescriptor[];
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "Nunca usado";
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

export function CopilotConnectionsClient() {
  const [data, setData] = useState<ConnectionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Estado para conceder campanha adicional a um cliente já conectado
  const [addingForClient, setAddingForClient] = useState<string | null>(null);
  const [selectedCampaignIds, setSelectedCampaignIds] = useState<string[]>([]);
  const [selectedScopes, setSelectedScopes] = useState<GmCopilotScope[]>(["campaign:read"]);
  const [ttlDays, setTtlDays] = useState<number>(30);

  const load = useCallback(async () => {
    try {
      const res = await gmFetch<ConnectionsResponse>("/api/mesa/conexoes-ia");
      setData(res);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao carregar conexões de IA.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    gmFetch<ConnectionsResponse>("/api/mesa/conexoes-ia")
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Falha ao carregar conexões de IA.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function copyEndpoint() {
    if (!data?.resourceUrl) return;
    try {
      await navigator.clipboard.writeText(data.resourceUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError("Não foi possível copiar o endereço automaticamente.");
    }
  }

  async function revokeGrant(grantId: string, campaignTitle: string) {
    setBusyKey(`grant:${grantId}`);
    setError(null);
    setNotice(null);
    try {
      await gmFetch("/api/mesa/conexoes-ia/revoke", {
        method: "POST",
        json: { mode: "grant", grantId },
      });
      setNotice(`Acesso à campanha "${campaignTitle}" revogado imediatamente.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao revogar acesso.");
    } finally {
      setBusyKey(null);
    }
  }

  async function revokeClient(clientId: string, clientName: string) {
    setBusyKey(`client:${clientId}`);
    setError(null);
    setNotice(null);
    try {
      await gmFetch("/api/mesa/conexoes-ia/revoke", {
        method: "POST",
        json: { mode: "client", clientId },
      });
      setNotice(
        `Conexão com "${clientName}" revogada completamente (tokens e autorizações invalidados).`,
      );
      if (addingForClient === clientId) setAddingForClient(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao revogar conexão.");
    } finally {
      setBusyKey(null);
    }
  }

  function openAddCampaignForm(conn: ConnectionSummary) {
    const consentedCopilotScopes = (data?.availableScopes ?? [])
      .map((s) => s.scope)
      .filter((s) => conn.oauthConsentScopes.includes(s));
    setAddingForClient(conn.clientId);
    setSelectedCampaignIds([]);
    setSelectedScopes(
      consentedCopilotScopes.length > 0 ? [consentedCopilotScopes[0]!] : ["campaign:read"],
    );
    setTtlDays(30);
  }

  async function saveAdditionalGrants(clientId: string) {
    if (selectedCampaignIds.length === 0 || selectedScopes.length === 0) return;
    setBusyKey(`add:${clientId}`);
    setError(null);
    setNotice(null);
    try {
      await gmFetch("/api/mesa/conexoes-ia/grants", {
        method: "POST",
        json: {
          clientId,
          campaignIds: selectedCampaignIds,
          scopes: selectedScopes,
          ttlDays,
        },
      });
      setAddingForClient(null);
      setSelectedCampaignIds([]);
      setNotice("Autorizações de campanha atualizadas.");
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao salvar autorização.",
      );
    } finally {
      setBusyKey(null);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12 text-sm text-[#b9a48a]">
        Carregando conexões do Copiloto MCP...
      </main>
    );
  }

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <div className="space-y-2">
        <Link
          href="/mesa"
          className="text-xs uppercase tracking-[0.2em] text-[#b9a48a] hover:text-[#d4a054]"
        >
          ← Voltar para Campanhas com Mestre
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold text-[#f3e6d0]">
            Conexões de IA (Copiloto MCP)
          </h1>
          <span
            className={`rounded-full border px-3 py-1 text-xs font-medium ${
              data?.mcpEnabled && data?.mcpAllowed
                ? "border-emerald-700/60 bg-emerald-950/50 text-emerald-200"
                : "border-[#3a2a1c] bg-[#1a130e] text-[#b9a48a]"
            }`}
          >
            {!data?.mcpEnabled
              ? "Desligado neste ambiente"
              : data.mcpAllowed
                ? "Ativo para piloto"
                : "Restrito à allowlist do piloto"}
          </span>
        </div>
        <p className="max-w-3xl text-sm text-[#b9a48a]">
          Conecte seu assistente compatível com MCP (ChatGPT, Codex, Antigravity ou MCP Inspector)
          usando OAuth 2.1 privado. O assistente usa sua própria franquia de IA e chama o DVinte
          apenas nas campanhas em que você é Mestre e autorizou explicitamente.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {/* Garantias de segurança */}
      <section className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-5 space-y-3">
        <h2 className="text-base font-semibold text-[#f0c36a]">
          Limites e segurança desta integração
        </h2>
        <ul className="grid gap-2 text-xs text-[#cbb89e] sm:grid-cols-2">
          <li>• Nenhuma chave de API de IA ou senha externa é armazenada no DVinte.</li>
          <li>• Nenhuma campanha é liberada automaticamente — seleção individual obrigatória.</li>
          <li>• Rascunhos de mapas, NPCs, fichas combatentes, elenco e encontros ficam privados do Mestre e nunca são publicados nem iniciam combate sozinhos.</li>
          <li>• Sem acesso a exclusões, administração, convites, perfil ou e-mail pessoal.</li>
          <li>• Revogar uma campanha ou conexão bloqueia chamadas imediatamente, mesmo com token ativo.</li>
          <li>• Permissões antigas de mapas não se ampliam automaticamente: novos escopos exigem novo consentimento explícito.</li>
        </ul>

        {data?.mcpEnabled && data?.mcpAllowed && data?.resourceUrl && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-wider text-[#b9a48a]">
                Endpoint MCP privado (OAuth 2.1 + CIMD)
              </p>
              <code className="block truncate text-xs text-[#f3e6d0]">
                {data.resourceUrl}
              </code>
            </div>
            <button
              type="button"
              onClick={() => void copyEndpoint()}
              className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-xs text-[#f3e6d0] hover:border-[#d4a054]"
            >
              {copied ? "Copiado!" : "Copiar URL"}
            </button>
          </div>
        )}
      </section>

      {/* Conexões registradas */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[#f3e6d0]">
          Assistentes conectados ({data?.connections.length ?? 0})
        </h2>

        {!data || data.connections.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#140f0c]/70 p-6 text-sm text-[#b9a48a]">
            Nenhum assistente conectado ainda. Quando você adicionar o servidor MCP do DVinte
            em um cliente compatível (OAuth 2.1), você será redirecionado para escolher
            manualmente qual campanha autorizar.
          </div>
        ) : (
          <div className="space-y-4">
            {data.connections.map((conn) => {
              const activeGrants = conn.grants.filter((g) => g.active);
              const inactiveGrants = conn.grants.filter((g) => !g.active);
              const consentedCopilotScopes = data.availableScopes.filter((s) =>
                conn.oauthConsentScopes.includes(s.scope),
              );
              const unconsentedCopilotScopes = data.availableScopes.filter(
                (s) => !conn.oauthConsentScopes.includes(s.scope),
              );

              return (
                <div
                  key={conn.clientId}
                  className="rounded-2xl border border-[#3a2a1c] bg-[#1b140f] p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-[#f3e6d0]">
                          {conn.clientName}
                        </h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] ${
                            conn.hasActiveOAuthConsent
                              ? "bg-emerald-950/70 text-emerald-200 border border-emerald-700/50"
                              : "bg-zinc-900 text-zinc-400 border border-zinc-700"
                          }`}
                        >
                          {conn.hasActiveOAuthConsent ? "OAuth ativo" : "OAuth revogado"}
                        </span>
                      </div>
                      <p className="truncate font-mono text-xs text-[#b9a48a]">
                        {conn.clientId}
                      </p>
                      {conn.oauthConsentScopes.length > 0 && (
                        <p className="text-xs text-[#b9a48a]">
                          Escopos consentidos:{" "}
                          <span className="text-[#f3e6d0]">
                            {conn.oauthConsentScopes.join(", ")}
                          </span>
                        </p>
                      )}
                      {conn.hasActiveOAuthConsent && unconsentedCopilotScopes.length > 0 && (
                        <p className="text-xs text-[#d4a054]">
                          Novos escopos disponíveis ainda não consentidos:{" "}
                          <span className="font-mono">
                            {unconsentedCopilotScopes.map((s) => s.scope).join(", ")}
                          </span>
                          . Reautorize ou reconecte pelo assistente para consentir explicitamente.
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {conn.hasActiveOAuthConsent && data.gmCampaigns.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            addingForClient === conn.clientId
                              ? setAddingForClient(null)
                              : openAddCampaignForm(conn)
                          }
                          className="rounded-lg border border-[#d4a054]/50 px-3 py-1.5 text-xs text-[#f0c36a] hover:bg-[#d4a054]/10"
                        >
                          {addingForClient === conn.clientId
                            ? "Cancelar"
                            : "+ Autorizar campanha"}
                        </button>
                      )}
                      {(conn.hasActiveOAuthConsent || activeGrants.length > 0) && (
                        <button
                          type="button"
                          disabled={busyKey === `client:${conn.clientId}`}
                          onClick={() => void revokeClient(conn.clientId, conn.clientName)}
                          className="rounded-lg border border-red-700/70 bg-red-950/40 px-3 py-1.5 text-xs text-red-200 hover:bg-red-900/50 disabled:opacity-50"
                        >
                          {busyKey === `client:${conn.clientId}`
                            ? "Revogando..."
                            : "Revogar conexão inteira"}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Formulário para conceder nova campanha dentro dos escopos já consentidos */}
                  {addingForClient === conn.clientId && (
                    <div className="rounded-xl border border-[#d4a054]/40 bg-[#140f0c] p-4 space-y-3">
                      <p className="text-xs font-medium text-[#f0c36a]">
                        Escolha explicitamente qual(is) campanha(s) autorizar para {conn.clientName}
                      </p>
                      <div className="grid gap-2">
                        {data.gmCampaigns.map((c) => {
                          const checked = selectedCampaignIds.includes(c.id);
                          return (
                            <label
                              key={c.id}
                              className="flex items-center gap-2.5 rounded-lg border border-[#3a2a1c] px-3 py-2 text-xs text-[#f3e6d0]"
                            >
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
                              <span className="font-medium">{c.title}</span>
                              <span className="ml-auto text-[11px] uppercase text-[#b9a48a]">
                                {c.status}
                              </span>
                            </label>
                          );
                        })}
                      </div>

                      <div className="space-y-1.5">
                        <p className="text-xs text-[#b9a48a]">
                          Escopos desta autorização (limitados aos já consentidos no OAuth):
                        </p>
                        <div className="flex flex-wrap gap-3">
                          {consentedCopilotScopes.map((s) => {
                            const checked = selectedScopes.includes(s.scope);
                            return (
                              <label
                                key={s.scope}
                                className="flex items-center gap-2 text-xs text-[#f3e6d0]"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    setSelectedScopes((prev) =>
                                      e.target.checked
                                        ? [...prev, s.scope]
                                        : prev.filter((x) => x !== s.scope),
                                    );
                                  }}
                                />
                                <span>{s.scope}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <label className="flex items-center gap-2 text-xs text-[#b9a48a]">
                          Expiração:
                          <select
                            value={ttlDays}
                            onChange={(e) => setTtlDays(Number(e.target.value))}
                            className="rounded-lg border border-[#3a2a1c] bg-[#1b140f] px-2 py-1 text-xs text-[#f3e6d0]"
                          >
                            <option value={7}>7 dias</option>
                            <option value={30}>30 dias</option>
                            <option value={90}>90 dias</option>
                          </select>
                        </label>
                        <button
                          type="button"
                          disabled={
                            selectedCampaignIds.length === 0 ||
                            selectedScopes.length === 0 ||
                            busyKey === `add:${conn.clientId}`
                          }
                          onClick={() => void saveAdditionalGrants(conn.clientId)}
                          className="rounded-lg bg-[#c45c26] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                        >
                          {busyKey === `add:${conn.clientId}`
                            ? "Salvando..."
                            : "Confirmar autorização"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Campanhas ativas */}
                  <div className="space-y-2">
                    <p className="text-xs font-medium uppercase tracking-wider text-[#b9a48a]">
                      Campanhas autorizadas ({activeGrants.length})
                    </p>
                    {activeGrants.length === 0 ? (
                      <p className="text-xs text-[#8f7c66]">
                        Nenhuma campanha ativa autorizada para este assistente.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#3a2a1c] rounded-xl border border-[#3a2a1c] bg-[#140f0c]">
                        {activeGrants.map((g) => (
                          <div
                            key={g.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                          >
                            <div className="space-y-0.5">
                              <Link
                                href={`/mesa/${g.campaignId}`}
                                className="font-semibold text-[#f3e6d0] hover:text-[#d4a054]"
                              >
                                {g.campaignTitle}
                              </Link>
                              <p className="text-[#b9a48a]">
                                Escopos:{" "}
                                <span className="text-[#f0c36a]">
                                  {g.scopes.join(", ")}
                                </span>
                                {" · "}Expira: {formatDateTime(g.expiresAt)}
                                {" · "}Último uso: {formatDateTime(g.lastUsedAt)}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={busyKey === `grant:${g.id}`}
                              onClick={() => void revokeGrant(g.id, g.campaignTitle)}
                              className="rounded-lg border border-red-700/60 px-3 py-1 text-xs text-red-200 hover:bg-red-950/50 disabled:opacity-50"
                            >
                              {busyKey === `grant:${g.id}`
                                ? "Revogando..."
                                : "Revogar campanha"}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {inactiveGrants.length > 0 && (
                    <details className="text-xs text-[#8f7c66]">
                      <summary className="cursor-pointer hover:text-[#b9a48a]">
                        Histórico de autorizações revogadas/expiradas ({inactiveGrants.length})
                      </summary>
                      <ul className="mt-2 space-y-1 pl-3">
                        {inactiveGrants.slice(0, 10).map((g) => (
                          <li key={g.id}>
                            {g.campaignTitle} ({g.scopes.join(", ")}) —{" "}
                            {g.revokedAt
                              ? `revogada em ${formatDateTime(g.revokedAt)}`
                              : `expirada em ${formatDateTime(g.expiresAt)}`}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
