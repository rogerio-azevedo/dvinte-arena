"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GM_MAP_PRESETS } from "@/lib/game/gm-campaign/presets";
import {
  DEFAULT_GM_SHOP_POLICY,
  type GmCampaignSettings,
  type GmCreatureSpec,
  type GmShopPolicySettings,
} from "@/lib/game/gm-campaign/types";
import type { CharacterBuild, HeroVitals } from "@/lib/rules/types";
import { CreatureBuilder } from "./CreatureBuilder";
import { EncounterBuilder, type SavedEncounterSummary } from "./EncounterBuilder";
import { gmFetch } from "./client-api";

interface CampaignDetail {
  id: string;
  title: string;
  description: string;
  status: "draft" | "active" | "archived";
  settings: GmCampaignSettings;
  role: "gm" | "player";
  you: string;
  privateNotes?: string;
  members: Array<{
    userId: string;
    role: "gm" | "player";
    alias: string;
    joinedAt: string;
    hero: {
      id: string;
      name: string;
      classId: string;
      level: number;
      vitals: HeroVitals;
    } | null;
  }>;
  sessions: Array<{
    id: string;
    title: string;
    phase: string;
    revision: number;
    openedAt: string;
    updatedAt: string;
    closedAt: string | null;
  }>;
  invites?: Array<{
    id: string;
    maxUses: number;
    usesCount: number;
    expiresAt: string;
    revokedAt: string | null;
    createdAt: string;
  }>;
  creatures?: GmCreatureSpec[];
  encounters?: SavedEncounterSummary[];
  myHero?: {
    id: string;
    name: string;
    classId: string;
    level: number;
    build: CharacterBuild;
    vitals: HeroVitals;
  } | null;
}

export function CampaignHubClient({ campaignId }: { campaignId: string }) {
  const router = useRouter();
  const [detail, setDetail] = useState<CampaignDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"overview" | "creatures" | "encounters">("overview");
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sessionTitle, setSessionTitle] = useState("");
  const [sessionMapPreset, setSessionMapPreset] = useState("camp-night");
  const [busy, setBusy] = useState(false);
  const [shopNotice, setShopNotice] = useState<string | null>(null);

  async function handleSaveShopPolicy(nextPolicy: GmShopPolicySettings) {
    if (!detail) return;
    setBusy(true);
    setShopNotice(null);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}`, {
        method: "PATCH",
        json: {
          settings: {
            ...detail.settings,
            shopPolicy: nextPolicy,
          },
        },
      });
      await load();
      setShopNotice(`Política de loja atualizada (${nextPolicy.settlementLabel ?? "Customizada"}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar política de loja.");
    } finally {
      setBusy(false);
    }
  }

  const load = useCallback(async () => {
    try {
      const data = await gmFetch<CampaignDetail>(`/api/mesa/${campaignId}`);
      setDetail(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar campanha.");
    } finally {
      setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    let active = true;
    gmFetch<CampaignDetail>(`/api/mesa/${campaignId}`)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Falha ao carregar campanha.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [campaignId]);

  async function handleCreateInvite() {
    setBusy(true);
    setError(null);
    try {
      const res = await gmFetch<{ token: string }>(`/api/mesa/${campaignId}/invites`, {
        method: "POST",
        json: { expiresInHours: 72, maxUses: 6 },
      });
      const url = `${window.location.origin}/mesa/convite/${res.token}`;
      setInviteLink(url);
      setCopied(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao gerar convite.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeInvite(inviteId: string) {
    try {
      await gmFetch(`/api/mesa/${campaignId}/invites`, {
        method: "DELETE",
        json: { inviteId },
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao revogar convite.");
    }
  }

  async function handleOpenSession(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await gmFetch<{ sessionId: string }>(`/api/mesa/${campaignId}/sessoes`, {
        method: "POST",
        json: {
          title: sessionTitle.trim() || undefined,
          mapPresetId: sessionMapPreset,
        },
      });
      router.push(`/mesa/${campaignId}/sessao/${res.sessionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao abrir sessão.");
      setBusy(false);
    }
  }

  async function handleToggleArchive() {
    if (!detail) return;
    setBusy(true);
    try {
      await gmFetch(`/api/mesa/${campaignId}`, {
        method: "PATCH",
        json: { status: detail.status === "archived" ? "active" : "archived" },
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao atualizar status.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-12 text-sm text-[#b9a48a]">
        Carregando campanha...
      </main>
    );
  }

  if (!detail) {
    return (
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-12">
        <p className="text-sm text-red-300">{error ?? "Campanha indisponível."}</p>
        <Link href="/mesa" className="text-sm text-[#d4a054] hover:underline">
          ← Voltar às campanhas
        </Link>
      </main>
    );
  }

  const isGm = detail.role === "gm";
  const partyBuilds: CharacterBuild[] = detail.members
    .filter((m) => m.hero)
    .map((m) => ({
      id: m.hero!.id,
      name: m.hero!.name,
      raceId: "human",
      classId: m.hero!.classId,
      level: m.hero!.level,
      alignment: "N",
      baseScores: { str: 12, dex: 12, con: 12, int: 10, wis: 10, cha: 10 },
      skillRanks: {},
      feats: [],
      weaponId: "longsword",
      armorId: null,
      shieldId: null,
      spells: [],
      xp: 0,
    }));

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <Link href="/mesa" className="text-xs uppercase tracking-[0.2em] text-[#b9a48a] hover:text-[#d4a054]">
            ← Minhas campanhas
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold text-[#f3e6d0] sm:text-3xl">{detail.title}</h1>
            <span className="rounded-full bg-[#d4a054]/20 px-2.5 py-0.5 text-xs font-medium text-[#f0c36a]">
              {isGm ? "Mestre" : "Jogador"}
            </span>
            {detail.status === "archived" && (
              <span className="rounded-full bg-stone-800 px-2.5 py-0.5 text-xs text-stone-300">
                Arquivada
              </span>
            )}
          </div>
          {detail.description && (
            <p className="max-w-3xl text-sm text-[#b9a48a]">{detail.description}</p>
          )}
        </div>
        {isGm && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggleArchive()}
            className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-xs text-[#b9a48a] hover:border-[#d4a054]"
          >
            {detail.status === "archived" ? "Desarquivar" : "Arquivar campanha"}
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Abas */}
      <div className="flex flex-wrap gap-2 border-b border-[#3a2a1c] pb-2">
        <button
          type="button"
          onClick={() => setTab("overview")}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${
            tab === "overview" ? "bg-[#c45c26] text-white" : "text-[#b9a48a] hover:text-[#f3e6d0]"
          }`}
        >
          Sessões & Grupo
        </button>
        {isGm && (
          <>
            <button
              type="button"
              onClick={() => setTab("creatures")}
              className={`rounded-lg px-4 py-2 text-sm font-medium ${
                tab === "creatures" ? "bg-[#c45c26] text-white" : "text-[#b9a48a] hover:text-[#f3e6d0]"
              }`}
            >
              Vilões & Monstros ({detail.creatures?.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setTab("encounters")}
              className={`rounded-lg px-4 py-2 text-sm font-medium ${
                tab === "encounters"
                  ? "bg-[#c45c26] text-white"
                  : "text-[#b9a48a] hover:text-[#f3e6d0]"
              }`}
            >
              Encontros & Ensaio ({detail.encounters?.length ?? 0})
            </button>
          </>
        )}
      </div>

      {tab === "overview" && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Sessões */}
          <section className="space-y-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5">
            <h2 className="text-lg font-semibold text-[#f0c36a]">Sessões da Mesa</h2>
            {isGm && detail.status !== "archived" && (
              <form
                onSubmit={handleOpenSession}
                className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-4"
              >
                <p className="text-xs font-medium text-[#d4a054]">Abrir nova sessão 3D</p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    value={sessionTitle}
                    onChange={(e) => setSessionTitle(e.target.value)}
                    placeholder="Ex.: Sessão 01 · A Vigília"
                    className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
                  />
                  <select
                    value={sessionMapPreset}
                    onChange={(e) => setSessionMapPreset(e.target.value)}
                    className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
                  >
                    {GM_MAP_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        Cena inicial: {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-lg bg-[#c45c26] px-4 py-2 text-sm font-medium text-white hover:bg-[#d9692f] disabled:opacity-50"
                >
                  {busy ? "Abrindo..." : "Abrir sessão ao vivo"}
                </button>
              </form>
            )}

            <div className="space-y-2">
              {detail.sessions.length === 0 ? (
                <p className="text-xs text-[#8f7b65]">Nenhuma sessão aberta ainda.</p>
              ) : (
                detail.sessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-[#f3e6d0]">{s.title}</p>
                      <p className="text-[11px] text-[#8f7b65]">
                        Fase: {s.phase} · Rev. {s.revision}
                      </p>
                    </div>
                    <Link
                      href={`/mesa/${detail.id}/sessao/${s.id}`}
                      className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#d9692f]"
                    >
                      {s.closedAt ? "Ver histórico" : "Entrar na mesa"}
                    </Link>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Grupo e Convites */}
          <section className="space-y-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-[#f0c36a]">
                Grupo ({detail.members.length})
              </h2>
              {isGm && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCreateInvite()}
                  className="rounded-lg border border-[#d4a054]/60 px-3 py-1.5 text-xs font-medium text-[#f0c36a] hover:bg-[#d4a054]/10"
                >
                  + Gerar link de convite
                </button>
              )}
            </div>

            {inviteLink && (
              <div className="space-y-2 rounded-xl border border-emerald-700/50 bg-emerald-950/30 p-3 text-xs">
                <p className="font-medium text-emerald-200">
                  Link de convite gerado (envie para seus jogadores):
                </p>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={inviteLink}
                    className="min-w-0 flex-1 rounded bg-[#140f0c] px-2.5 py-1.5 text-[11px] text-[#f3e6d0]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(inviteLink);
                      setCopied(true);
                    }}
                    className="rounded bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    {copied ? "Copiado!" : "Copiar"}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {detail.members.map((m) => (
                <div
                  key={m.userId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3"
                >
                  <div>
                    <p className="text-sm font-medium text-[#f3e6d0]">
                      {m.alias}{" "}
                      <span className="text-xs text-[#8f7b65]">
                        ({m.role === "gm" ? "Mestre" : "Jogador"})
                      </span>
                    </p>
                    {m.hero ? (
                      <p className="text-xs text-[#b9a48a]">
                        {m.hero.name} · Nv {m.hero.level} ({m.hero.classId}) · PV{" "}
                        <strong className="text-emerald-300">
                          {m.hero.vitals.currentHp}/{m.hero.vitals.maxHpSnapshot ?? "?"}
                        </strong>
                        {m.hero.vitals.conditions.length > 0 && (
                          <span className="ml-1 text-amber-300">
                            · {m.hero.vitals.conditions.join(", ")}
                          </span>
                        )}
                      </p>
                    ) : (
                      <p className="text-xs text-[#8f7b65]">
                        {m.role === "gm" ? "Direção da mesa (sem herói)" : "Sem herói vinculado"}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {isGm && detail.invites && detail.invites.length > 0 && (
              <div className="space-y-1.5 border-t border-[#3a2a1c] pt-3">
                <p className="text-xs font-medium text-[#8f7b65]">Convites recentes</p>
                {detail.invites.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between text-[11px] text-[#b9a48a]"
                  >
                    <span>
                      Usos {inv.usesCount}/{inv.maxUses} ·{" "}
                      {inv.revokedAt ? "Revogado" : `Expira ${new Date(inv.expiresAt).toLocaleDateString("pt-BR")}`}
                    </span>
                    {!inv.revokedAt && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeInvite(inv.id)}
                        className="text-red-300 hover:underline"
                      >
                        Revogar
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Política de Loja da Campanha (Fase 6) */}
          {isGm && (
            <section className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5 lg:col-span-2">
              {(() => {
                const policy: GmShopPolicySettings = {
                  ...DEFAULT_GM_SHOP_POLICY,
                  ...(detail.settings.shopPolicy ?? {}),
                };
                const presets: Array<{ label: string; value: GmShopPolicySettings }> = [
                  {
                    label: "Livre (SRD completo)",
                    value: {
                      ...DEFAULT_GM_SHOP_POLICY,
                      settlementLabel: "Livre",
                    },
                  },
                  {
                    label: "Aldeia (≤ 100 PO, sem mágicos)",
                    value: {
                      shopEnabled: true,
                      settlementLabel: "Aldeia",
                      maxItemPriceGp: 100,
                      allowMagicItems: false,
                      allowScrolls: false,
                      allowCustomForge: false,
                      resaleRatio: 0.5,
                      blockedItemIds: policy.blockedItemIds,
                    },
                  },
                  {
                    label: "Vila (≤ 800 PO)",
                    value: {
                      shopEnabled: true,
                      settlementLabel: "Vila",
                      maxItemPriceGp: 800,
                      allowMagicItems: true,
                      allowScrolls: true,
                      allowCustomForge: false,
                      resaleRatio: 0.5,
                      blockedItemIds: policy.blockedItemIds,
                    },
                  },
                  {
                    label: "Cidade (≤ 3.000 PO)",
                    value: {
                      shopEnabled: true,
                      settlementLabel: "Cidade",
                      maxItemPriceGp: 3000,
                      allowMagicItems: true,
                      allowScrolls: true,
                      allowCustomForge: true,
                      resaleRatio: 0.5,
                      blockedItemIds: policy.blockedItemIds,
                    },
                  },
                  {
                    label: "Loja Fechada (em masmorra)",
                    value: {
                      ...policy,
                      shopEnabled: false,
                      settlementLabel: "Masmorra (fechada)",
                    },
                  },
                ];
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-semibold text-[#f0c36a]">
                          Política de Loja da Campanha
                        </h2>
                        <p className="text-xs text-[#b9a48a]">
                          Atual:{" "}
                          <strong className="text-[#f3e6d0]">
                            {policy.shopEnabled
                              ? `${policy.settlementLabel ?? "Customizada"} · ${
                                  policy.maxItemPriceGp
                                    ? `teto ${policy.maxItemPriceGp.toLocaleString("pt-BR")} PO`
                                    : "sem teto de PO"
                                } · revenda ${Math.round(policy.resaleRatio * 100)}%`
                              : "Loja fechada"}
                          </strong>
                        </p>
                      </div>
                      {shopNotice && (
                        <span className="text-xs text-emerald-300">{shopNotice}</span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {presets.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSaveShopPolicy(preset.value)}
                          className="rounded-lg border border-[#3a2a1c] bg-[#18110d] px-3 py-1.5 text-xs text-[#f3e6d0] hover:border-[#d4a054]/70 disabled:opacity-50"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-4 pt-1 text-xs text-[#d6c3a9]">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={policy.allowMagicItems}
                          disabled={busy}
                          onChange={(e) =>
                            void handleSaveShopPolicy({
                              ...policy,
                              allowMagicItems: e.target.checked,
                            })
                          }
                          className="accent-[#c45c26]"
                        />
                        Permitir itens mágicos
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={policy.allowScrolls}
                          disabled={busy}
                          onChange={(e) =>
                            void handleSaveShopPolicy({
                              ...policy,
                              allowScrolls: e.target.checked,
                            })
                          }
                          className="accent-[#c45c26]"
                        />
                        Permitir pergaminhos
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={policy.allowCustomForge}
                          disabled={busy}
                          onChange={(e) =>
                            void handleSaveShopPolicy({
                              ...policy,
                              allowCustomForge: e.target.checked,
                            })
                          }
                          className="accent-[#c45c26]"
                        />
                        Permitir forja sob medida
                      </label>
                    </div>
                  </>
                );
              })()}
            </section>
          )}
        </div>
      )}

      {tab === "creatures" && isGm && (
        <CreatureBuilder
          campaignId={detail.id}
          creatures={detail.creatures ?? []}
          onChanged={load}
        />
      )}

      {tab === "encounters" && isGm && (
        <EncounterBuilder
          campaignId={detail.id}
          partyBuilds={partyBuilds}
          creatures={detail.creatures ?? []}
          encounters={detail.encounters ?? []}
          onChanged={load}
        />
      )}
    </main>
  );
}
