"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  isCampaignHeroScope,
  isCampaignTableScope,
  isCharacterGlobalScope,
  type CampaignHeroScope,
  type CharacterGlobalScope,
  type GmCopilotScope,
  type GmCopilotScopeDescriptor,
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

interface CharacterGrantView {
  id: string;
  clientId: string;
  clientName: string;
  characterId: string;
  characterName: string;
  scopes: CharacterGlobalScope[];
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  active: boolean;
}

interface CampaignHeroGrantView {
  id: string;
  clientId: string;
  clientName: string;
  campaignId: string;
  campaignTitle: string;
  heroId: string;
  heroName: string;
  accessMode: "owner" | "gm_authorized";
  scopes: CampaignHeroScope[];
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
  characterGrants?: CharacterGrantView[];
  campaignHeroGrants?: CampaignHeroGrantView[];
}

interface GmCampaignChoice {
  id: string;
  title: string;
  status: string;
  updatedAt: string;
}

interface GlobalCharacterChoice {
  id: string;
  name: string;
  level: number;
  classSummary: string;
  goldCp: number;
  shopRevision: number;
  updatedAt: string;
}

interface CampaignHeroChoice {
  campaignId: string;
  campaignTitle: string;
  campaignStatus: string;
  heroId: string;
  heroName: string;
  classSummary: string;
  level: number;
  goldCp: number;
  accessMode: "owner" | "gm_authorized";
  canGrantWrite: boolean;
  maxCartGp: number | null;
}

interface HeroShopPermissionView {
  id: string;
  campaignId: string;
  campaignTitle: string;
  heroId: string;
  heroName: string;
  allowRead: boolean;
  allowWrite: boolean;
  maxCartGp: number | null;
  expiresAt: string;
  revokedAt: string | null;
  active: boolean;
  createdAt: string;
}

interface PendingShopQuoteView {
  quoteId: string;
  clientName: string;
  contextType: "global" | "gm_hero";
  characterId: string;
  characterName: string;
  campaignId: string | null;
  actorRole: "owner" | "gm";
  status: string;
  summary: {
    balanceBeforeCp?: number;
    balanceAfterCp?: number;
    grossSpendCp?: number;
  };
  approvalUrl: string;
  expiresAt: string;
  createdAt: string;
}

interface HeroGrimoirePermissionView {
  id: string;
  campaignId: string;
  campaignTitle: string;
  heroId: string;
  heroName: string;
  allowRead: boolean;
  allowWrite: boolean;
  expiresAt: string;
  revokedAt: string | null;
  active: boolean;
  createdAt: string;
}

interface PendingGrimoireQuoteView {
  quoteId: string;
  clientName: string;
  contextType: "global" | "gm_hero";
  characterId: string;
  characterName: string;
  campaignId: string | null;
  actorRole: "owner" | "gm";
  status: string;
  requiresGmTimeApproval?: boolean;
  sessionId?: string | null;
  sheetApproved?: boolean;
  gmTimeApproved?: boolean;
  summary: {
    operations?: Array<{ labelPt?: string }>;
    totalCostCp?: number;
  };
  approvalUrl: string;
  expiresAt: string;
  createdAt: string;
}

interface PendingGmTimeGrimoireQuoteView {
  quoteId: string;
  clientName: string;
  characterId: string;
  characterName: string;
  campaignId: string | null;
  campaignTitle: string;
  status: string;
  sessionId: string | null;
  sheetApproved: boolean;
  gmTimeApproved: boolean;
  summary: {
    operations?: Array<{ labelPt?: string }>;
  };
  approvalUrl: string;
  expiresAt: string;
  createdAt: string;
}

interface ConnectionsResponse {
  mcpEnabled: boolean;
  mcpAllowed: boolean;
  resourceUrl: string;
  connections: ConnectionSummary[];
  gmCampaigns: GmCampaignChoice[];
  globalCharacters?: GlobalCharacterChoice[];
  campaignHeroes?: CampaignHeroChoice[];
  heroShopPermissions?: HeroShopPermissionView[];
  heroGrimoirePermissions?: HeroGrimoirePermissionView[];
  pendingShopQuotes?: PendingShopQuoteView[];
  pendingGrimoireQuotes?: PendingGrimoireQuoteView[];
  pendingGmTimeGrimoireQuotes?: PendingGmTimeGrimoireQuoteView[];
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

function formatGp(cp: number): string {
  return `${Math.floor(cp / 100).toLocaleString("pt-BR")} PO`;
}

export function CopilotConnectionsClient() {
  const [data, setData] = useState<ConnectionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Estado para conceder campanha / personagem global / herói de campanha adicional
  const [addMode, setAddMode] = useState<
    { clientId: string; kind: "campaign" | "global_character" | "campaign_hero" } | null
  >(null);
  const [selectedCampaignIds, setSelectedCampaignIds] = useState<string[]>([]);
  const [selectedCharIds, setSelectedCharIds] = useState<string[]>([]);
  const [selectedHeroKeys, setSelectedHeroKeys] = useState<string[]>([]);
  const [selectedScopes, setSelectedScopes] = useState<GmCopilotScope[]>([]);
  const [ttlDays, setTtlDays] = useState<number>(30);

  // Permissão de loja ao Mestre em um gm_hero próprio
  const [permHeroKey, setPermHeroKey] = useState<string>("");
  const [permAllowWrite, setPermAllowWrite] = useState<boolean>(false);
  const [permMaxCartGp, setPermMaxCartGp] = useState<string>("");

  // Permissão de grimório ao Mestre em um gm_hero próprio (independente de loja)
  const [grimoirePermHeroKey, setGrimoirePermHeroKey] = useState<string>("");
  const [grimoirePermAllowWrite, setGrimoirePermAllowWrite] = useState<boolean>(false);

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

  async function revokeGrant(
    mode: "grant" | "character_grant" | "campaign_hero_grant",
    grantId: string,
    label: string,
  ) {
    setBusyKey(`${mode}:${grantId}`);
    setError(null);
    setNotice(null);
    try {
      await gmFetch("/api/mesa/conexoes-ia/revoke", {
        method: "POST",
        json: { mode, grantId },
      });
      setNotice(`Acesso a "${label}" revogado imediatamente.`);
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
        `Conexão com "${clientName}" revogada completamente (tokens, grants e cestas pendentes invalidados).`,
      );
      if (addMode?.clientId === clientId) setAddMode(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao revogar conexão.");
    } finally {
      setBusyKey(null);
    }
  }

  function openAddForm(
    conn: ConnectionSummary,
    kind: "campaign" | "global_character" | "campaign_hero",
  ) {
    const consentedScopes = (data?.availableScopes ?? [])
      .map((s) => s.scope)
      .filter((s) => conn.oauthConsentScopes.includes(s))
      .filter((s) =>
        kind === "campaign"
          ? isCampaignTableScope(s)
          : kind === "global_character"
            ? isCharacterGlobalScope(s)
            : isCampaignHeroScope(s),
      );
    setAddMode({ clientId: conn.clientId, kind });
    setSelectedCampaignIds([]);
    setSelectedCharIds([]);
    setSelectedHeroKeys([]);
    setSelectedScopes(consentedScopes.length > 0 ? [consentedScopes[0]!] : []);
    setTtlDays(30);
  }

  async function saveAdditionalGrants() {
    if (!addMode || selectedScopes.length === 0) return;
    setBusyKey(`add:${addMode.clientId}:${addMode.kind}`);
    setError(null);
    setNotice(null);
    try {
      if (addMode.kind === "campaign") {
        if (selectedCampaignIds.length === 0) return;
        await gmFetch("/api/mesa/conexoes-ia/grants", {
          method: "POST",
          json: {
            mode: "campaign",
            clientId: addMode.clientId,
            campaignIds: selectedCampaignIds,
            scopes: selectedScopes,
            ttlDays,
          },
        });
        setNotice("Autorizações de campanha atualizadas.");
      } else if (addMode.kind === "global_character") {
        if (selectedCharIds.length === 0) return;
        await gmFetch("/api/mesa/conexoes-ia/grants", {
          method: "POST",
          json: {
            mode: "global_character",
            clientId: addMode.clientId,
            characterIds: selectedCharIds,
            scopes: selectedScopes,
            ttlDays,
          },
        });
        setNotice("Autorizações de personagens globais atualizadas.");
      } else {
        const targets = selectedHeroKeys
          .map((k) => {
            const [campaignId, heroId] = k.split("::");
            return campaignId && heroId ? { campaignId, heroId } : null;
          })
          .filter((t): t is { campaignId: string; heroId: string } => t !== null);
        if (targets.length === 0) return;
        await gmFetch("/api/mesa/conexoes-ia/grants", {
          method: "POST",
          json: {
            mode: "campaign_hero",
            clientId: addMode.clientId,
            targets,
            scopes: selectedScopes,
            ttlDays,
          },
        });
        setNotice("Autorizações de heróis de campanha atualizadas.");
      }
      setAddMode(null);
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao salvar autorização.",
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function grantGmHeroShopPermission() {
    const [campaignId, heroId] = permHeroKey.split("::");
    if (!campaignId || !heroId) return;
    setBusyKey("perm:grant");
    setError(null);
    setNotice(null);
    try {
      const parsedCap = permMaxCartGp.trim() ? Number(permMaxCartGp.trim()) : null;
      await gmFetch("/api/mesa/conexoes-ia/hero-permissions", {
        method: "POST",
        json: {
          action: "grant",
          campaignId,
          heroId,
          allowRead: true,
          allowWrite: permAllowWrite,
          maxCartGp: parsedCap !== null && Number.isFinite(parsedCap) ? parsedCap : null,
          ttlDays: 30,
        },
      });
      setPermHeroKey("");
      setPermAllowWrite(false);
      setPermMaxCartGp("");
      setNotice("Permissão de loja ao Mestre registrada para seu herói.");
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao conceder permissão ao Mestre.",
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function revokeHeroShopPerm(permissionId: string, heroName: string) {
    setBusyKey(`perm:revoke:${permissionId}`);
    setError(null);
    setNotice(null);
    try {
      await gmFetch("/api/mesa/conexoes-ia/hero-permissions", {
        method: "POST",
        json: { action: "revoke", domain: "shop", permissionId },
      });
      setNotice(`Permissão de loja ao Mestre revogada para "${heroName}".`);
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao revogar permissão ao Mestre.",
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function grantGmHeroGrimoirePerm() {
    const [campaignId, heroId] = grimoirePermHeroKey.split("::");
    if (!campaignId || !heroId) return;
    setBusyKey("grimoire-perm:grant");
    setError(null);
    setNotice(null);
    try {
      await gmFetch("/api/mesa/conexoes-ia/hero-permissions", {
        method: "POST",
        json: {
          action: "grant",
          domain: "grimoire",
          campaignId,
          heroId,
          allowRead: true,
          allowWrite: grimoirePermAllowWrite,
          ttlDays: 30,
        },
      });
      setGrimoirePermHeroKey("");
      setGrimoirePermAllowWrite(false);
      setNotice("Permissão de grimório ao Mestre registrada para seu herói.");
      await load();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Falha ao conceder permissão de grimório ao Mestre.",
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function revokeHeroGrimoirePerm(permissionId: string, heroName: string) {
    setBusyKey(`grimoire-perm:revoke:${permissionId}`);
    setError(null);
    setNotice(null);
    try {
      await gmFetch("/api/mesa/conexoes-ia/hero-permissions", {
        method: "POST",
        json: { action: "revoke", domain: "grimoire", permissionId },
      });
      setNotice(`Permissão de grimório ao Mestre revogada para "${heroName}".`);
      await load();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Falha ao revogar permissão de grimório ao Mestre.",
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

  const globalCharacters = data?.globalCharacters ?? [];
  const campaignHeroes = data?.campaignHeroes ?? [];
  const ownCampaignHeroes = campaignHeroes.filter((h) => h.accessMode === "owner");
  const heroShopPermissions = data?.heroShopPermissions ?? [];
  const heroGrimoirePermissions = data?.heroGrimoirePermissions ?? [];
  const pendingShopQuotes = data?.pendingShopQuotes ?? [];
  const pendingGrimoireQuotes = data?.pendingGrimoireQuotes ?? [];
  const pendingGmTimeGrimoireQuotes = data?.pendingGmTimeGrimoireQuotes ?? [];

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
          <h1 className="text-2xl font-semibold text-[#f3e6d0] sm:text-3xl">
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
          Conecte seu assistente compatível com MCP usando OAuth 2.1 privado. Controle
          separadamente o acesso por campanha, por personagem global próprio e por herói de
          campanha — e aprove cestas de loja/equipamento com confirmação verificável em 1 clique.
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

      {/* Cestas de loja aguardando confirmação */}
      {pendingShopQuotes.length > 0 && (
        <section className="rounded-2xl border border-[#d4a054]/60 bg-[#23180e] p-5 space-y-3">
          <h2 className="text-base font-semibold text-[#f0c36a]">
            Cestas de Loja aguardando sua confirmação ({pendingShopQuotes.length})
          </h2>
          <div className="divide-y divide-[#3a2a1c] rounded-xl border border-[#3a2a1c] bg-[#140f0c]">
            {pendingShopQuotes.map((q) => (
              <div
                key={q.quoteId}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#f3e6d0]">
                    {q.characterName}{" "}
                    <span className="font-normal text-[#b9a48a]">
                      ({q.contextType === "global" ? "Global" : "Herói de Campanha"} ·{" "}
                      {q.clientName})
                    </span>
                  </p>
                  <p className="text-[#b9a48a]">
                    Saldo: {formatGp(q.summary.balanceBeforeCp ?? 0)} →{" "}
                    {formatGp(q.summary.balanceAfterCp ?? 0)} · Expira:{" "}
                    {formatDateTime(q.expiresAt)}
                  </p>
                </div>
                <Link
                  href={q.approvalUrl}
                  className="rounded-lg bg-[#c45c26] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#d9692f]"
                >
                  Revisar e confirmar →
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Autorizações de relógio (+15 min Anyspell na Mesa) aguardando o Mestre */}
      {pendingGmTimeGrimoireQuotes.length > 0 && (
        <section className="rounded-2xl border border-amber-600/70 bg-amber-950/35 p-5 space-y-3">
          <h2 className="text-base font-semibold text-amber-200">
            Autorizações de Mestre (+15 min · Anyspell na Mesa) ({pendingGmTimeGrimoireQuotes.length})
          </h2>
          <p className="text-xs text-amber-100/80">
            Jogadores solicitaram preparo Anyspell em sessão aberta da Mesa. Como Mestre ativo,
            revise o impacto no relógio compartilhado (+15 min / +900s) antes de autorizar.
          </p>
          <div className="divide-y divide-[#3a2a1c] rounded-xl border border-[#3a2a1c] bg-[#140f0c]">
            {pendingGmTimeGrimoireQuotes.map((q) => (
              <div
                key={q.quoteId}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#f3e6d0]">
                    {q.characterName}{" "}
                    <span className="font-normal text-[#b9a48a]">
                      (Campanha {q.campaignTitle} · {q.clientName})
                    </span>
                  </p>
                  <p className="text-[#b9a48a]">
                    Ficha: {q.sheetApproved ? "Aprovada" : "Pendente"} · Relógio +15 min:{" "}
                    {q.gmTimeApproved ? "Autorizado" : "Aguardando Mestre"} · Expira:{" "}
                    {formatDateTime(q.expiresAt)}
                  </p>
                </div>
                <Link
                  href={q.approvalUrl}
                  className="rounded-lg bg-[#c45c26] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#d9692f]"
                >
                  Revisar e autorizar +15 min →
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Propostas de grimório aguardando confirmação */}
      {pendingGrimoireQuotes.length > 0 && (
        <section className="rounded-2xl border border-indigo-700/60 bg-indigo-950/30 p-5 space-y-3">
          <h2 className="text-base font-semibold text-indigo-200">
            Propostas de Grimório aguardando sua confirmação ({pendingGrimoireQuotes.length})
          </h2>
          <div className="divide-y divide-[#3a2a1c] rounded-xl border border-[#3a2a1c] bg-[#140f0c]">
            {pendingGrimoireQuotes.map((q) => (
              <div
                key={q.quoteId}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#f3e6d0]">
                    {q.characterName}{" "}
                    <span className="font-normal text-[#b9a48a]">
                      ({q.contextType === "global" ? "Global" : "Herói de Campanha"} ·{" "}
                      {q.clientName})
                    </span>
                  </p>
                  <p className="text-[#b9a48a]">
                    {q.requiresGmTimeApproval
                      ? `Anyspell na Mesa (+15 min) · Ficha: ${q.sheetApproved ? "Aprovada" : "Pendente"} · Mestre: ${q.gmTimeApproved ? "Autorizado" : "Pendente"}`
                      : `Operações: ${q.summary.operations?.length ?? 0}`}{" "}
                    · Expira: {formatDateTime(q.expiresAt)}
                  </p>
                </div>
                <Link
                  href={q.approvalUrl}
                  className="rounded-lg bg-[#c45c26] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#d9692f]"
                >
                  Revisar grimório →
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Garantias de segurança */}
      <section className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-5 space-y-3">
        <h2 className="text-base font-semibold text-[#f0c36a]">
          Limites e segurança desta integração
        </h2>
        <ul className="grid gap-2 text-xs text-[#cbb89e] sm:grid-cols-2">
          <li>• Nenhuma chave de API de IA ou senha externa é armazenada no DVinte.</li>
          <li>• Nenhuma campanha ou ficha é liberada automaticamente — seleção individual obrigatória.</li>
          <li>• Fichas globais são estritamente do próprio dono; ser Mestre não dá acesso a globais de jogadores.</li>
          <li>• Compras e equipamento via MCP exigem prévia canônica + sua aprovação verificável em 1 clique.</li>
          <li>• Revogar um grant ou conexão bloqueia chamadas imediatamente, mesmo com token ativo.</li>
          <li>• Permissões antigas nunca se ampliam automaticamente: novos escopos exigem novo consentimento explícito.</li>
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
            manualmente quais campanhas ou fichas autorizar.
          </div>
        ) : (
          <div className="space-y-4">
            {data.connections.map((conn) => {
              const activeGrants = conn.grants.filter((g) => g.active);
              const inactiveGrants = conn.grants.filter((g) => !g.active);
              const activeCharGrants = (conn.characterGrants ?? []).filter((g) => g.active);
              const activeHeroGrants = (conn.campaignHeroGrants ?? []).filter((g) => g.active);

              const consentedCampaignScopes = data.availableScopes.filter(
                (s) => isCampaignTableScope(s.scope) && conn.oauthConsentScopes.includes(s.scope),
              );
              const consentedGlobalScopes = data.availableScopes.filter(
                (s) =>
                  isCharacterGlobalScope(s.scope) && conn.oauthConsentScopes.includes(s.scope),
              );
              const consentedHeroShopScopes = data.availableScopes.filter(
                (s) =>
                  isCampaignHeroScope(s.scope) && conn.oauthConsentScopes.includes(s.scope),
              );
              const unconsentedCopilotScopes = data.availableScopes.filter(
                (s) => !conn.oauthConsentScopes.includes(s.scope),
              );

              const activeFormHere = addMode?.clientId === conn.clientId ? addMode : null;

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
                          . Reautorize pelo assistente para consentir explicitamente.
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {conn.hasActiveOAuthConsent &&
                        consentedCampaignScopes.length > 0 &&
                        data.gmCampaigns.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              activeFormHere?.kind === "campaign"
                                ? setAddMode(null)
                                : openAddForm(conn, "campaign")
                            }
                            className="rounded-lg border border-[#d4a054]/50 px-3 py-1.5 text-xs text-[#f0c36a] hover:bg-[#d4a054]/10"
                          >
                            + Autorizar campanha
                          </button>
                        )}
                      {conn.hasActiveOAuthConsent &&
                        consentedGlobalScopes.length > 0 &&
                        globalCharacters.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              activeFormHere?.kind === "global_character"
                                ? setAddMode(null)
                                : openAddForm(conn, "global_character")
                            }
                            className="rounded-lg border border-sky-700/60 px-3 py-1.5 text-xs text-sky-200 hover:bg-sky-950/40"
                          >
                            + Autorizar personagem global
                          </button>
                        )}
                      {conn.hasActiveOAuthConsent &&
                        consentedHeroShopScopes.length > 0 &&
                        campaignHeroes.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              activeFormHere?.kind === "campaign_hero"
                                ? setAddMode(null)
                                : openAddForm(conn, "campaign_hero")
                            }
                            className="rounded-lg border border-purple-700/60 px-3 py-1.5 text-xs text-purple-200 hover:bg-purple-950/40"
                          >
                            + Autorizar herói de campanha
                          </button>
                        )}
                      {(conn.hasActiveOAuthConsent ||
                        activeGrants.length > 0 ||
                        activeCharGrants.length > 0 ||
                        activeHeroGrants.length > 0) && (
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

                  {/* Formulário inline para adicionar grants dentro dos escopos já consentidos */}
                  {activeFormHere && (
                    <div className="rounded-xl border border-[#d4a054]/40 bg-[#140f0c] p-4 space-y-3">
                      <p className="text-xs font-medium text-[#f0c36a]">
                        {activeFormHere.kind === "campaign"
                          ? `Escolha qual(is) campanha(s) autorizar para ${conn.clientName}`
                          : activeFormHere.kind === "global_character"
                            ? `Escolha qual(is) personagem(ns) global(is) próprio(s) autorizar para ${conn.clientName}`
                            : `Escolha qual(is) herói(s) de campanha autorizar para ${conn.clientName}`}
                      </p>

                      {activeFormHere.kind === "campaign" && (
                        <div className="grid gap-2">
                          {data.gmCampaigns.map((c) => (
                            <label
                              key={c.id}
                              className="flex items-center gap-2.5 rounded-lg border border-[#3a2a1c] px-3 py-2 text-xs text-[#f3e6d0]"
                            >
                              <input
                                type="checkbox"
                                checked={selectedCampaignIds.includes(c.id)}
                                onChange={(e) =>
                                  setSelectedCampaignIds((prev) =>
                                    e.target.checked
                                      ? [...prev, c.id]
                                      : prev.filter((id) => id !== c.id),
                                  )
                                }
                              />
                              <span className="font-medium">{c.title}</span>
                              <span className="ml-auto text-[11px] uppercase text-[#b9a48a]">
                                {c.status}
                              </span>
                            </label>
                          ))}
                        </div>
                      )}

                      {activeFormHere.kind === "global_character" && (
                        <div className="grid gap-2">
                          {globalCharacters.map((ch) => (
                            <label
                              key={ch.id}
                              className="flex items-center gap-2.5 rounded-lg border border-[#3a2a1c] px-3 py-2 text-xs text-[#f3e6d0]"
                            >
                              <input
                                type="checkbox"
                                checked={selectedCharIds.includes(ch.id)}
                                onChange={(e) =>
                                  setSelectedCharIds((prev) =>
                                    e.target.checked
                                      ? [...prev, ch.id]
                                      : prev.filter((id) => id !== ch.id),
                                  )
                                }
                              />
                              <span className="font-medium">
                                {ch.name} ({ch.classSummary})
                              </span>
                              <span className="ml-auto text-[11px] text-[#b9a48a]">
                                {formatGp(ch.goldCp)}
                              </span>
                            </label>
                          ))}
                        </div>
                      )}

                      {activeFormHere.kind === "campaign_hero" && (
                        <div className="grid gap-2">
                          {campaignHeroes.map((h) => {
                            const key = `${h.campaignId}::${h.heroId}`;
                            return (
                              <label
                                key={key}
                                className="flex items-center gap-2.5 rounded-lg border border-[#3a2a1c] px-3 py-2 text-xs text-[#f3e6d0]"
                              >
                                <input
                                  type="checkbox"
                                  checked={selectedHeroKeys.includes(key)}
                                  onChange={(e) =>
                                    setSelectedHeroKeys((prev) =>
                                      e.target.checked
                                        ? [...prev, key]
                                        : prev.filter((k) => k !== key),
                                    )
                                  }
                                />
                                <span className="font-medium">
                                  {h.heroName} · {h.campaignTitle}
                                </span>
                                <span className="ml-auto text-[11px] text-[#b9a48a]">
                                  {h.accessMode === "owner" ? "Seu gm_hero" : "GM autorizado"}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <p className="text-xs text-[#b9a48a]">
                          Escopos desta autorização (limitados aos já consentidos no OAuth):
                        </p>
                        <div className="flex flex-wrap gap-3">
                          {(activeFormHere.kind === "campaign"
                            ? consentedCampaignScopes
                            : activeFormHere.kind === "global_character"
                              ? consentedGlobalScopes
                              : consentedHeroShopScopes
                          ).map((s) => (
                            <label
                              key={s.scope}
                              className="flex items-center gap-2 text-xs text-[#f3e6d0]"
                            >
                              <input
                                type="checkbox"
                                checked={selectedScopes.includes(s.scope)}
                                onChange={(e) =>
                                  setSelectedScopes((prev) =>
                                    e.target.checked
                                      ? [...prev, s.scope]
                                      : prev.filter((x) => x !== s.scope),
                                  )
                                }
                              />
                              <span>{s.scope}</span>
                            </label>
                          ))}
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
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setAddMode(null)}
                            className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-xs text-[#b9a48a]"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={
                              selectedScopes.length === 0 ||
                              (activeFormHere.kind === "campaign" &&
                                selectedCampaignIds.length === 0) ||
                              (activeFormHere.kind === "global_character" &&
                                selectedCharIds.length === 0) ||
                              (activeFormHere.kind === "campaign_hero" &&
                                selectedHeroKeys.length === 0) ||
                              busyKey !== null
                            }
                            onClick={() => void saveAdditionalGrants()}
                            className="rounded-lg bg-[#c45c26] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                          >
                            Confirmar autorização
                          </button>
                        </div>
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
                              onClick={() => void revokeGrant("grant", g.id, g.campaignTitle)}
                              className="rounded-lg border border-red-700/60 px-3 py-1 text-xs text-red-200 hover:bg-red-950/50 disabled:opacity-50"
                            >
                              Revogar campanha
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Personagens globais autorizados */}
                  <div className="space-y-2">
                    <p className="text-xs font-medium uppercase tracking-wider text-sky-300/90">
                      Personagens globais autorizados ({activeCharGrants.length})
                    </p>
                    {activeCharGrants.length === 0 ? (
                      <p className="text-xs text-[#8f7c66]">
                        Nenhum personagem global autorizado para este assistente.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#3a2a1c] rounded-xl border border-[#3a2a1c] bg-[#140f0c]">
                        {activeCharGrants.map((g) => (
                          <div
                            key={g.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                          >
                            <div className="space-y-0.5">
                              <p className="font-semibold text-[#f3e6d0]">
                                {g.characterName}{" "}
                                <span className="font-mono text-[10px] text-[#8f7c66]">
                                  ({g.characterId})
                                </span>
                              </p>
                              <p className="text-[#b9a48a]">
                                Escopos:{" "}
                                <span className="text-sky-200">{g.scopes.join(", ")}</span>
                                {" · "}Expira: {formatDateTime(g.expiresAt)}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={busyKey === `character_grant:${g.id}`}
                              onClick={() =>
                                void revokeGrant("character_grant", g.id, g.characterName)
                              }
                              className="rounded-lg border border-red-700/60 px-3 py-1 text-xs text-red-200 hover:bg-red-950/50 disabled:opacity-50"
                            >
                              Revogar personagem
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Heróis de campanha autorizados */}
                  <div className="space-y-2">
                    <p className="text-xs font-medium uppercase tracking-wider text-purple-300/90">
                      Heróis de campanha autorizados — gm_hero ({activeHeroGrants.length})
                    </p>
                    {activeHeroGrants.length === 0 ? (
                      <p className="text-xs text-[#8f7c66]">
                        Nenhum herói de campanha autorizado para loja ou grimório MCP.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#3a2a1c] rounded-xl border border-[#3a2a1c] bg-[#140f0c]">
                        {activeHeroGrants.map((g) => (
                          <div
                            key={g.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                          >
                            <div className="space-y-0.5">
                              <p className="font-semibold text-[#f3e6d0]">
                                {g.heroName}{" "}
                                <span className="font-normal text-[#b9a48a]">
                                  · {g.campaignTitle} (
                                  {g.accessMode === "owner" ? "próprio" : "GM autorizado"})
                                </span>
                              </p>
                              <p className="text-[#b9a48a]">
                                Escopos:{" "}
                                <span className="text-purple-200">{g.scopes.join(", ")}</span>
                                {" · "}Expira: {formatDateTime(g.expiresAt)}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={busyKey === `campaign_hero_grant:${g.id}`}
                              onClick={() =>
                                void revokeGrant("campaign_hero_grant", g.id, g.heroName)
                              }
                              className="rounded-lg border border-red-700/60 px-3 py-1 text-xs text-red-200 hover:bg-red-950/50 disabled:opacity-50"
                            >
                              Revogar herói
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

      {/* Permissão explícita do jogador dono de gm_hero para o Mestre operar loja via MCP */}
      {ownCampaignHeroes.length > 0 && (
        <section className="min-w-0 overflow-hidden rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[#f0c36a]">
              Permissão de Loja ao Mestre nos seus Heróis de Campanha
            </h2>
            <p className="text-xs text-[#b9a48a]">
              Opcional e revogável a qualquer momento. Permite ao Mestre da campanha consultar e/ou
              ajudar a equipar o seu <code>gm_hero</code> via MCP (nunca afeta sua ficha global e
              é 100% independente de permissão temporária de combate).
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <select
              name="gmHeroPermissionHero"
              aria-label="Herói de campanha"
              value={permHeroKey}
              onChange={(e) => setPermHeroKey(e.target.value)}
              className="w-full min-w-0 max-w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0] sm:col-span-2"
            >
              <option value="">Selecione seu herói de campanha...</option>
              {ownCampaignHeroes.map((h) => (
                <option
                  key={`${h.campaignId}::${h.heroId}`}
                  value={`${h.campaignId}::${h.heroId}`}
                >
                  {h.heroName} — {h.campaignTitle}
                </option>
              ))}
            </select>
            <input
              name="gmHeroPermissionMaxCartGp"
              aria-label="Teto em PO por cesta (opcional)"
              type="number"
              min={0}
              placeholder="Teto PO/cesta (opcional)"
              value={permMaxCartGp}
              onChange={(e) => setPermMaxCartGp(e.target.value)}
              className="w-full min-w-0 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
            />
            <label className="flex w-full min-w-0 items-center gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]">
              <input
                name="gmHeroPermissionAllowWrite"
                type="checkbox"
                checked={permAllowWrite}
                onChange={(e) => setPermAllowWrite(e.target.checked)}
              />
              <span>Permitir compra/equipar</span>
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={!permHeroKey || busyKey === "perm:grant"}
              onClick={() => void grantGmHeroShopPermission()}
              className="rounded-lg bg-[#c45c26] px-4 py-2 text-xs font-medium text-white disabled:opacity-40"
            >
              {busyKey === "perm:grant" ? "Salvando..." : "Conceder permissão ao Mestre"}
            </button>
          </div>

          {heroShopPermissions.filter((p) => p.active).length > 0 && (
            <div className="divide-y divide-[#3a2a1c] rounded-xl border border-[#3a2a1c] bg-[#140f0c]">
              {heroShopPermissions
                .filter((p) => p.active)
                .map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#f3e6d0]">
                        {p.heroName}{" "}
                        <span className="font-normal text-[#b9a48a]">· {p.campaignTitle}</span>
                      </p>
                      <p className="text-[#b9a48a]">
                        Permissão: {p.allowWrite ? "Leitura + Compra/Equipar" : "Somente leitura"}
                        {p.maxCartGp != null ? ` · Teto: ${p.maxCartGp} PO/cesta` : ""}
                        {" · "}Expira: {formatDateTime(p.expiresAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey === `perm:revoke:${p.id}`}
                      onClick={() => void revokeHeroShopPerm(p.id, p.heroName)}
                      className="rounded-lg border border-red-700/60 px-3 py-1 text-xs text-red-200 hover:bg-red-950/50 disabled:opacity-50"
                    >
                      Revogar permissão
                    </button>
                  </div>
                ))}
            </div>
          )}
        </section>
      )}

      {/* Permissão explícita do jogador dono de gm_hero para o Mestre operar GRIMÓRIO via MCP */}
      {ownCampaignHeroes.length > 0 && (
        <section className="min-w-0 overflow-hidden rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-5 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-indigo-200">
              Permissão de Grimório ao Mestre nos seus Heróis de Campanha
            </h2>
            <p className="text-xs text-[#b9a48a]">
              Totalmente independente da permissão de loja e de combate. Permite ao Mestre consultar
              e/ou propor organização do grimório do seu <code>gm_hero</code> via MCP (nunca afeta
              ficha global, nunca concede descanso nem edita durante sessão ao vivo).
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select
              name="gmHeroGrimoirePermissionHero"
              aria-label="Herói de campanha para grimório"
              value={grimoirePermHeroKey}
              onChange={(e) => setGrimoirePermHeroKey(e.target.value)}
              className="w-full min-w-0 max-w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0] sm:col-span-2"
            >
              <option value="">Selecione seu herói de campanha...</option>
              {ownCampaignHeroes.map((h) => (
                <option
                  key={`${h.campaignId}::${h.heroId}`}
                  value={`${h.campaignId}::${h.heroId}`}
                >
                  {h.heroName} — {h.campaignTitle}
                </option>
              ))}
            </select>
            <label className="flex w-full min-w-0 items-center gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]">
              <input
                name="gmHeroGrimoirePermissionAllowWrite"
                type="checkbox"
                checked={grimoirePermAllowWrite}
                onChange={(e) => setGrimoirePermAllowWrite(e.target.checked)}
              />
              <span>Permitir organizar grimório</span>
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={!grimoirePermHeroKey || busyKey === "grimoire-perm:grant"}
              onClick={() => void grantGmHeroGrimoirePerm()}
              className="rounded-lg bg-indigo-700 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-600 disabled:opacity-40"
            >
              {busyKey === "grimoire-perm:grant"
                ? "Salvando..."
                : "Conceder permissão de grimório ao Mestre"}
            </button>
          </div>

          {heroGrimoirePermissions.filter((p) => p.active).length > 0 && (
            <div className="divide-y divide-[#3a2a1c] rounded-xl border border-[#3a2a1c] bg-[#140f0c]">
              {heroGrimoirePermissions
                .filter((p) => p.active)
                .map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#f3e6d0]">
                        {p.heroName}{" "}
                        <span className="font-normal text-[#b9a48a]">· {p.campaignTitle}</span>
                      </p>
                      <p className="text-[#b9a48a]">
                        Permissão de grimório:{" "}
                        {p.allowWrite ? "Leitura + Organizar Grimório" : "Somente leitura"}
                        {" · "}Expira: {formatDateTime(p.expiresAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey === `grimoire-perm:revoke:${p.id}`}
                      onClick={() => void revokeHeroGrimoirePerm(p.id, p.heroName)}
                      className="rounded-lg border border-red-700/60 px-3 py-1 text-xs text-red-200 hover:bg-red-950/50 disabled:opacity-50"
                    >
                      Revogar permissão
                    </button>
                  </div>
                ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
