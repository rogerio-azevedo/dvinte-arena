"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import {
  isCampaignHeroScope,
  isCampaignTableScope,
  isCharacterGlobalScope,
  type GmCopilotScope,
  type GmCopilotScopeDescriptor,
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
  globalCharacters?: Array<{
    id: string;
    name: string;
    level: number;
    classSummary: string;
    goldCp: number;
    alreadyAuthorized: boolean;
    existingScopes: GmCopilotScope[];
    existingExpiresAt: string | null;
  }>;
  campaignHeroes?: Array<{
    campaignId: string;
    campaignTitle: string;
    campaignStatus: string;
    heroId: string;
    heroName: string;
    level: number;
    classSummary: string;
    goldCp: number | null;
    accessMode: "owner" | "gm_authorized";
    canGrantWrite: boolean;
    maxCartGp: number | null;
    alreadyAuthorized: boolean;
    existingScopes: GmCopilotScope[];
    existingExpiresAt: string | null;
  }>;
}

function formatGp(cp: number): string {
  return `${Math.floor(cp / 100).toLocaleString("pt-BR")} PO`;
}

function dedupeCopilotScopes(scopes: readonly GmCopilotScope[]): GmCopilotScope[] {
  return Array.from(new Set(scopes));
}

// Only an explicit empty eligible-target list may suppress a NEW permission.
// Existing OAuth scopes must remain selected unless the user explicitly removes
// them: the server narrows/revokes grants when omitted from the submitted set.
function noEligibleTargetReason(context: ConsentContextResponse, scope: GmCopilotScope): string | null {
  if (isCampaignHeroScope(scope) && context.campaignHeroes?.length === 0) {
    return "Nenhum herói de campanha elegível. É necessário um gm_hero próprio ou autorizado pelo jogador.";
  }
  if (isCampaignTableScope(scope) && context.gmCampaigns.length === 0) {
    return "Nenhuma campanha elegível em que você seja Mestre ativo.";
  }
  if (isCharacterGlobalScope(scope) && context.globalCharacters?.length === 0) {
    return "Nenhum personagem global próprio elegível.";
  }
  return null;
}

function wasConsented(context: ConsentContextResponse, scope: GmCopilotScope): boolean {
  return Boolean(context.existingOAuthConsentScopes?.includes(scope) ||
    context.previouslyConsentedScopes?.includes(scope));
}

function unavailableNewScope(context: ConsentContextResponse, scope: GmCopilotScope): boolean {
  return !wasConsented(context, scope) && noEligibleTargetReason(context, scope) !== null;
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
  const [contextQuery, setContextQuery] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => Boolean(signedOAuthQuery));
  const [error, setError] = useState<string | null>(() =>
    signedOAuthQuery
      ? null
      : "Parâmetros assinados de autorização OAuth ausentes. Inicie a conexão pelo cliente MCP.",
  );
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);

  // Nenhum alvo selecionado automaticamente — escolha explícita do usuário.
  const [selectedCampaignIds, setSelectedCampaignIds] = useState<string[]>([]);
  const [selectedGlobalCharIds, setSelectedGlobalCharIds] = useState<string[]>([]);
  const [selectedCampaignHeroKeys, setSelectedCampaignHeroKeys] = useState<string[]>([]);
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
        setContextQuery(signedOAuthQuery);
        // Pré-marca apenas os escopos pedidos pelo cliente e os já consentidos anteriormente
        // (preservados em reautorizações incrementais). Escopos adicionais opcionais nascem
        // estritamente DESMARCADOS para consentimento explícito.
        setSelectedScopes(
          dedupeCopilotScopes([
            ...res.requestedCopilotScopes.filter((scope) => !unavailableNewScope(res, scope)),
            ...(res.previouslyConsentedScopes ?? []),
          ]),
        );
        setSelectedCampaignIds([]);
        setSelectedGlobalCharIds([]);
        setSelectedCampaignHeroKeys([]);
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
    if (checked && context && unavailableNewScope(context, scope)) return;
    setSelectedScopes((prev) =>
      checked
        ? dedupeCopilotScopes([...prev, scope])
        : prev.filter((s) => s !== scope),
    );
  }

  const wantsCampaignTable = selectedScopes.some(isCampaignTableScope);
  const wantsGlobalCharacters = selectedScopes.some(isCharacterGlobalScope);
  const wantsCampaignHeroes = selectedScopes.some(isCampaignHeroScope);
  const totalSelectedTargets =
    selectedCampaignIds.length +
    selectedGlobalCharIds.length +
    selectedCampaignHeroKeys.length;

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
    if (!signedOAuthQuery || !context || contextQuery !== signedOAuthQuery || busy) return;
    if (selectedScopes.length === 0) {
      setError("Selecione ao menos uma permissão.");
      return;
    }
    if (totalSelectedTargets === 0) {
      setError(
        "Selecione ao menos uma campanha, personagem global ou herói de campanha para autorizar.",
      );
      return;
    }

    const campaignHeroTargets = selectedCampaignHeroKeys
      .map((key) => {
        const [campaignId, heroId] = key.split("::");
        return campaignId && heroId ? { campaignId, heroId } : null;
      })
      .filter((t): t is { campaignId: string; heroId: string } => t !== null);

    setBusy("approve");
    setError(null);
    try {
      const grantRes = await gmFetch<{
        ok: true;
        acceptedScopeString: string;
      }>("/api/mesa/conexoes-ia/consent", {
        method: "POST",
        json: {
          oauthQuery: signedOAuthQuery,
          campaignIds: selectedCampaignIds,
          globalCharacterIds: selectedGlobalCharIds,
          campaignHeroTargets,
          scopes: selectedScopes,
          ttlDays,
        },
      });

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
        Verificando cliente MCP e alvos elegíveis...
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
  const globalCharacters = context?.globalCharacters ?? [];
  const campaignHeroes = context?.campaignHeroes ?? [];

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
          Revise cuidadosamente o cliente, os escopos e escolha manualmente quais campanhas,
          personagens globais próprios ou heróis de campanha este assistente poderá acessar.
          Você pode revogar tudo instantaneamente em{" "}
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

      {context && contextQuery === signedOAuthQuery && (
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
                abaixo (você pode desmarcar qualquer uma). Apenas os itens selecionados no passo 2
                terão suas autorizações ampliadas ou renovadas. Desmarcar uma permissão
                anterior reduz o acesso existente.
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
                const unavailable = unavailableNewScope(context, desc.scope);
                const targetReason = noEligibleTargetReason(context, desc.scope);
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
                      disabled={unavailable}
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
                        {targetReason && (
                          <p className="text-amber-200">
                            {targetReason} {unavailable
                              ? "Esta nova permissão não será concedida nesta autorização."
                              : "Permissão anterior preservada; desmarque somente se quiser removê-la."}
                          </p>
                        )}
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
                  const unavailable = unavailableNewScope(context, desc.scope);
                  const targetReason = noEligibleTargetReason(context, desc.scope);
                  return (
                    <label
                      key={desc.scope}
                      className="flex items-start gap-3 rounded-xl border border-emerald-900/50 bg-[#121612] p-3.5 text-xs"
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={checked}
                        disabled={unavailable}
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
                        {targetReason && (
                          <p className="text-amber-200">
                            {targetReason} {unavailable
                              ? "Esta nova permissão não será concedida nesta autorização."
                              : "Permissão anterior preservada; desmarque somente se quiser removê-la."}
                          </p>
                        )}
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
                  const unavailable = unavailableNewScope(context, desc.scope);
                  const targetReason = noEligibleTargetReason(context, desc.scope);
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
                        disabled={unavailable}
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
                        {targetReason && (
                          <p className="text-amber-200">
                            {targetReason} {unavailable
                              ? "Esta nova permissão não será concedida nesta autorização."
                              : "Permissão anterior preservada; desmarque somente se quiser removê-la."}
                          </p>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            <p className="text-[11px] text-[#8f7c66]">
              Compras/equipamento e alterações de grimório via MCP sempre exigem sua aprovação
              verificável no DVinte; nunca alteram XP, atributos base, domínios, descanso, combates
              ativos ou fichas de terceiros.
            </p>
          </section>

          {/* Passo 2 — Seleção explícita de alvos (nenhum pré-marcado) */}
          <section className="rounded-2xl border border-[#d4a054]/40 bg-[#1a130e] p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#f0c36a]">
                2. Escolha os alvos autorizados (nenhum marcado por padrão)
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

            {wantsCampaignTable && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#cbb89e]">
                  Campanhas com Mestre (escopos campaign:* / session:*)
                </h3>
                {context.gmCampaigns.length === 0 ? (
                  <p className="text-xs text-amber-200">
                    Você não possui nenhuma campanha em que seja Mestre ativo.
                  </p>
                ) : (
                  context.gmCampaigns.map((c) => {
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
                  })
                )}
              </div>
            )}

            {wantsGlobalCharacters && (
              <div className="space-y-2 border-t border-[#3a2a1c] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                  Seus personagens globais (escopos character:*)
                </h3>
                <p className="text-[11px] text-[#b9a48a]">
                  Apenas personagens da sua própria conta. Escolha individualmente quais fichas
                  liberar (ex.: cópias de teste).
                </p>
                {globalCharacters.length === 0 ? (
                  <p className="text-xs text-amber-200">
                    Você ainda não possui personagens globais cadastrados.
                  </p>
                ) : (
                  globalCharacters.map((ch) => {
                    const checked = selectedGlobalCharIds.includes(ch.id);
                    return (
                      <label
                        key={ch.id}
                        className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                          checked
                            ? "border-sky-600 bg-sky-950/30"
                            : "border-[#3a2a1c] bg-[#140f0c]"
                        }`}
                      >
                        <span className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={checked}
                            onChange={(e) => {
                              setSelectedGlobalCharIds((prev) =>
                                e.target.checked
                                  ? [...prev, ch.id]
                                  : prev.filter((id) => id !== ch.id),
                              );
                            }}
                          />
                          <span className="space-y-0.5">
                            <span className="block font-medium text-[#f3e6d0]">
                              {ch.name}{" "}
                              <span className="text-xs font-normal text-[#b9a48a]">
                                ({ch.classSummary})
                              </span>
                            </span>
                            <span className="block text-[11px] text-[#b9a48a]">
                              Saldo: {formatGp(ch.goldCp)}
                              {ch.alreadyAuthorized && ch.existingScopes.length > 0
                                ? ` · Atual: ${ch.existingScopes.join(", ")}`
                                : ""}
                            </span>
                          </span>
                        </span>
                        <span className="rounded-full border border-sky-800/60 bg-sky-950/50 px-2 py-0.5 text-[10px] text-sky-200">
                          Global
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            )}

            {wantsCampaignHeroes && (
              <div className="space-y-2 border-t border-[#3a2a1c] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-purple-300">
                  Heróis de campanha — gm_hero (escopos campaign:shop:* / campaign:grimoire:*)
                </h3>
                <p className="text-[11px] text-[#b9a48a]">
                  Inclui seu próprio herói em cada campanha e heróis de jogadores que concederam
                  permissão explícita de loja ou grimório ao Mestre (separadas entre si).
                </p>
                {campaignHeroes.length === 0 ? (
                  <p className="text-xs text-amber-200">
                    Nenhum herói de campanha elegível encontrado.
                  </p>
                ) : (
                  campaignHeroes.map((h) => {
                    const key = `${h.campaignId}::${h.heroId}`;
                    const checked = selectedCampaignHeroKeys.includes(key);
                    return (
                      <label
                        key={key}
                        className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm transition ${
                          checked
                            ? "border-purple-600 bg-purple-950/30"
                            : "border-[#3a2a1c] bg-[#140f0c]"
                        }`}
                      >
                        <span className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={checked}
                            onChange={(e) => {
                              setSelectedCampaignHeroKeys((prev) =>
                                e.target.checked
                                  ? [...prev, key]
                                  : prev.filter((k) => k !== key),
                              );
                            }}
                          />
                          <span className="space-y-0.5">
                            <span className="block font-medium text-[#f3e6d0]">
                              {h.heroName}{" "}
                              <span className="text-xs font-normal text-[#b9a48a]">
                                ({h.classSummary})
                              </span>
                            </span>
                            <span className="block text-[11px] text-[#b9a48a]">
                              Campanha: {h.campaignTitle}
                              {typeof h.goldCp === "number" ? ` · Saldo: ${formatGp(h.goldCp)}` : ""}
                              {h.maxCartGp != null ? ` · Teto: ${h.maxCartGp} PO` : ""}
                            </span>
                          </span>
                        </span>
                        <span className="rounded-full border border-purple-800/60 bg-purple-950/50 px-2 py-0.5 text-[10px] text-purple-200">
                          {h.accessMode === "owner" ? "Seu gm_hero" : "GM autorizado"}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            )}

            <p className="text-[11px] text-[#8f7c66]">
              Itens não marcados não recebem acesso e mantêm suas autorizações atuais sem
              ampliação.
            </p>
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
                totalSelectedTargets === 0 ||
                selectedScopes.length === 0
              }
              onClick={() => void handleApprove()}
              className="rounded-xl bg-[#c45c26] px-5 py-2.5 text-sm font-medium text-white shadow hover:bg-[#d9692f] disabled:opacity-40"
            >
              {busy === "approve"
                ? "Autorizando..."
                : !wantsGlobalCharacters && !wantsCampaignHeroes
                  ? `Autorizar (${selectedCampaignIds.length} campanha${selectedCampaignIds.length === 1 ? "" : "s"})`
                  : `Autorizar (${totalSelectedTargets} alvo${totalSelectedTargets === 1 ? "" : "s"})`}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
