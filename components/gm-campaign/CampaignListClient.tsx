"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { GmCampaignMode, GmProgressionMethod } from "@/lib/game/gm-campaign/organizer";
import type { AiDifficulty } from "@/lib/rules/types";
import { gmFetch, newIdempotencyKey } from "./client-api";

interface CampaignSummary {
  id: string;
  title: string;
  description: string;
  status: "draft" | "active" | "archived";
  role: "gm" | "player";
  alias: string;
  updatedAt: string;
  activeSession: {
    id: string;
    title: string;
    phase: string;
    updatedAt: string;
  } | null;
}

export function CampaignListClient() {
  const router = useRouter();
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [campaignMode, setCampaignMode] = useState<GmCampaignMode>("fresh");
  const [title, setTitle] = useState("");
  const [worldName, setWorldName] = useState("");
  const [progressionMethod, setProgressionMethod] = useState<GmProgressionMethod>("milestone");
  const [startingLevel, setStartingLevel] = useState(1);
  const [currentWhereWeAre, setCurrentWhereWeAre] = useState("");
  const [description, setDescription] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [alias, setAlias] = useState("Mestre");
  const [aiDifficulty, setAiDifficulty] = useState<AiDifficulty>("heroic");
  const [showEnemyHp, setShowEnemyHp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showCopilotLink, setShowCopilotLink] = useState(false);

  useEffect(() => {
    let active = true;
    gmFetch<CampaignSummary[]>("/api/mesa")
      .then((list) => {
        if (!active) return;
        setCampaigns(list);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Falha ao carregar campanhas.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    gmFetch<{ mcpEnabled: boolean; mcpAllowed: boolean }>("/api/mesa/conexoes-ia")
      .then((res) => {
        if (active && res.mcpEnabled && res.mcpAllowed) {
          setShowCopilotLink(true);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await gmFetch<{ id: string }>("/api/mesa", {
        method: "POST",
        json: {
          title: title.trim(),
          description: description.trim(),
          privateNotes: privateNotes.trim() || undefined,
          alias: alias.trim() || "Mestre",
          settings: {
            version: 1,
            showEnemyHpToPlayers: showEnemyHp,
            allowPlayerFreeRoll: true,
            defaultAiDifficulty: aiDifficulty,
          },
          idempotencyKey: newIdempotencyKey("camp"),
        },
      });
      // Persiste perfil inicial (mundo, nível, "já estamos jogando") sem bloquear se migration pendente
      try {
        await gmFetch(`/api/mesa/${created.id}/overview`, {
          method: "PATCH",
          json: {
            mode: campaignMode,
            worldName: worldName.trim(),
            progressionMethod,
            startingLevel,
            currentWhereWeAre: currentWhereWeAre.trim(),
            premisePrivate: privateNotes.trim() || undefined,
          },
        });
      } catch {
        // Campanha já criada com sucesso; perfil pode ser completado no Hub.
      }
      router.push(`/mesa/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar campanha.");
      setSubmitting(false);
    }
  }

  const asGm = campaigns.filter((c) => c.role === "gm" && c.status !== "archived");
  const asPlayer = campaigns.filter((c) => c.role === "player" && c.status !== "archived");
  const archived = campaigns.filter((c) => c.status === "archived");

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <Link href="/" className="text-xs uppercase tracking-[0.2em] text-[#b9a48a] hover:text-[#d4a054]">
            ← Voltar ao início
          </Link>
          <h1 className="text-3xl font-semibold text-[#f3e6d0]">Campanha com Mestre</h1>
          <p className="max-w-2xl text-sm text-[#b9a48a]">
            Prepare suas mesas, crie vilões de classe e encontros táticos, convide jogadores online
            e conduza a sessão no PC ou celular com IA híbrida e regras 3.5.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {showCopilotLink && (
            <Link
              href="/mesa/conexoes-ia"
              className="rounded-xl border border-[#3a2a1c] bg-[#1a130e] px-3.5 py-2.5 text-sm text-[#d4a054] hover:border-[#d4a054]/60"
            >
              Conexões IA (MCP)
            </Link>
          )}
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="rounded-xl bg-[#c45c26] px-4 py-2.5 text-sm font-medium text-white shadow hover:bg-[#d9692f]"
          >
            {showCreate ? "Fechar formulário" : "+ Nova Campanha como Mestre"}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-2xl border border-[#d4a054]/40 bg-[#221812] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-[#f0c36a]">
                {campaignMode === "resumed"
                  ? "Retomar campanha em andamento"
                  : "Criar nova campanha do zero"}
              </h2>
              <p className="text-xs text-[#b9a48a]">
                {campaignMode === "resumed"
                  ? "Cadastre capítulos passados, elenco e recaps sem gerar XP ou combates retroativos."
                  : "Apenas o nome é obrigatório. Nenhum mapa ou história pronta é imposto."}
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-1 text-xs">
              <button
                type="button"
                onClick={() => setCampaignMode("fresh")}
                className={`rounded-lg px-3 py-1.5 font-medium ${
                  campaignMode === "fresh" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
                }`}
              >
                Criar do zero
              </button>
              <button
                type="button"
                onClick={() => setCampaignMode("resumed")}
                className={`rounded-lg px-3 py-1.5 font-medium ${
                  campaignMode === "resumed" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
                }`}
              >
                Já estamos jogando
              </button>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-xs text-[#b9a48a]">
              Nome da campanha *
              <input
                required
                minLength={2}
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  campaignMode === "resumed"
                    ? "Ex.: As Cinzas do Primeiro Deus"
                    : "Ex.: Cerco de Pedra Alta"
                }
                className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-[#b9a48a]">
              Seu apelido como mestre
              <input
                minLength={2}
                maxLength={30}
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                placeholder="Mestre"
                className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
              />
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-xs text-[#b9a48a]">
              Mundo / Cenário (opcional)
              <input
                maxLength={100}
                value={worldName}
                onChange={(e) => setWorldName(e.target.value)}
                placeholder="Ex.: Mundo próprio"
                className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-xs text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-[#b9a48a]">
              Progressão
              <select
                value={progressionMethod}
                onChange={(e) =>
                  setProgressionMethod(e.target.value as GmProgressionMethod)
                }
                className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-xs text-[#f3e6d0]"
              >
                <option value="milestone">Marcos narrativos</option>
                <option value="xp">XP tradicional</option>
                <option value="hybrid">Híbrido</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs text-[#b9a48a]">
              {campaignMode === "resumed" ? "Nível atual do grupo (1–20)" : "Nível inicial (1–20)"}
              <input
                type="number"
                min={1}
                max={20}
                value={startingLevel}
                onChange={(e) =>
                  setStartingLevel(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                }
                className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-xs text-[#f3e6d0]"
              />
            </label>
          </div>
          {campaignMode === "resumed" && (
            <label className="flex flex-col gap-1.5 text-xs text-[#b9a48a]">
              Onde o grupo está agora (opcional — pode importar capítulos e notas depois)
              <input
                maxLength={800}
                value={currentWhereWeAre}
                onChange={(e) => setCurrentWhereWeAre(e.target.value)}
                placeholder="Ex.: Capítulo 3 · Após o cerco, preparando a entrada nas ruínas..."
                className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-xs text-[#f3e6d0]"
              />
            </label>
          )}
          <label className="flex flex-col gap-1.5 text-xs text-[#b9a48a]">
            Sinopse pública (visível para os jogadores)
            <textarea
              rows={2}
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Uma fronteira sitiada onde antigos pactos estão sendo cobrados..."
              className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-[#b9a48a]">
            Notas privadas do mestre (nunca enviadas aos jogadores)
            <textarea
              rows={2}
              maxLength={4000}
              value={privateNotes}
              onChange={(e) => setPrivateNotes(e.target.value)}
              placeholder="Segredos de enredo, facções, reforços e tramas ocultas..."
              className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-3 py-2 text-sm text-[#f3e6d0]"
            />
          </label>
          <div className="flex flex-wrap items-center gap-6 pt-1 text-xs text-[#d6c3a9]">
            <label className="flex items-center gap-2">
              Tática padrão da IA:
              <select
                value={aiDifficulty}
                onChange={(e) => setAiDifficulty(e.target.value as AiDifficulty)}
                className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
              >
                <option value="explorer">Explorador</option>
                <option value="adventurer">Aventureiro</option>
                <option value="heroic">Heroico (veteranos)</option>
                <option value="nightmare">Pesadelo</option>
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={showEnemyHp}
                onChange={(e) => setShowEnemyHp(e.target.checked)}
                className="accent-[#c45c26]"
              />
              Mostrar PV numérico de inimigos para jogadores (padrão: faixas qualitativas)
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-[#3a2a1c] px-4 py-2 text-sm text-[#b9a48a]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#c45c26] px-5 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {submitting ? "Criando..." : "Criar campanha"}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-sm text-[#b9a48a]">Carregando suas mesas...</p>
      ) : (
        <div className="space-y-8">
          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-[#d4a054]">
              Minhas mesas como mestre ({asGm.length})
            </h2>
            {asGm.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1b130f] p-6 text-sm text-[#b9a48a]">
                Você ainda não mestra nenhuma campanha. Clique em <strong>+ Nova Campanha como Mestre</strong> acima para começar.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {asGm.map((camp) => (
                  <div
                    key={camp.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-semibold text-[#f3e6d0]">{camp.title}</h3>
                        <span className="rounded-full bg-[#d4a054]/20 px-2.5 py-0.5 text-[11px] font-medium text-[#f0c36a]">
                          Mestre
                        </span>
                      </div>
                      {camp.description && (
                        <p className="line-clamp-2 text-xs text-[#b9a48a]">{camp.description}</p>
                      )}
                      {camp.activeSession && (
                        <p className="text-xs text-[#9de6b1]">
                          ● Sessão aberta ({camp.activeSession.phase}): {camp.activeSession.title}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/mesa/${camp.id}`}
                        className="rounded-lg border border-[#d4a054]/60 px-3.5 py-1.5 text-xs font-medium text-[#f0c36a] hover:bg-[#d4a054]/10"
                      >
                        Preparar mesa
                      </Link>
                      {camp.activeSession && (
                        <Link
                          href={`/mesa/${camp.id}/sessao/${camp.activeSession.id}`}
                          className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#d9692f]"
                        >
                          Retomar sessão ao vivo
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-[#d4a054]">
              Mesas como jogador ({asPlayer.length})
            </h2>
            {asPlayer.length === 0 ? (
              <p className="text-xs text-[#8f7b65]">
                Quando um mestre te enviar um link de convite, a campanha aparecerá aqui.
              </p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {asPlayer.map((camp) => (
                  <div
                    key={camp.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-semibold text-[#f3e6d0]">{camp.title}</h3>
                        <span className="rounded-full bg-sky-900/40 px-2.5 py-0.5 text-[11px] font-medium text-sky-200">
                          Jogador
                        </span>
                      </div>
                      {camp.description && (
                        <p className="line-clamp-2 text-xs text-[#b9a48a]">{camp.description}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={`/mesa/${camp.id}`}
                        className="rounded-lg border border-[#3a2a1c] px-3.5 py-1.5 text-xs text-[#e6d7be] hover:border-[#d4a054]"
                      >
                        Ver campanha
                      </Link>
                      {camp.activeSession && (
                        <Link
                          href={`/mesa/${camp.id}/sessao/${camp.activeSession.id}`}
                          className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 text-xs font-medium text-white"
                        >
                          Entrar na sessão
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {archived.length > 0 && (
            <section className="space-y-2 pt-2">
              <h2 className="text-sm font-medium text-[#8f7b65]">
                Arquivadas ({archived.length})
              </h2>
              <div className="flex flex-wrap gap-2">
                {archived.map((c) => (
                  <Link
                    key={c.id}
                    href={`/mesa/${c.id}`}
                    className="rounded-lg border border-[#3a2a1c] bg-[#1a120e] px-3 py-1.5 text-xs text-[#8f7b65] hover:text-[#d4a054]"
                  >
                    {c.title}
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </main>
  );
}
