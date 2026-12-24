"use client";

import { useState } from "react";
import { CLASSES, RACES } from "@/lib/data/srd";
import type {
  GmCampaignOverview,
  GmContentVisibility,
  GmNarrativeHook,
  GmProgressionMethod,
  GmRosterHero,
} from "@/lib/game/gm-campaign/organizer";
import { gmFetch } from "./client-api";

interface CampaignOverviewPanelProps {
  campaignId: string;
  isGm: boolean;
  overview: GmCampaignOverview;
  joinedMembers: Array<{
    userId: string;
    role: "gm" | "player";
    alias: string;
    hero: {
      id: string;
      name: string;
      classId: string;
      level: number;
      vitals: { currentHp: number; maxHpSnapshot?: number };
    } | null;
  }>;
  initialRosterId?: string;
  onRefresh: () => Promise<void>;
  onNavigate: (
    section:
      | "sessions"
      | "chapters"
      | "world"
      | "journal"
      | "import"
      | "encounters"
      | "creatures",
  ) => void;
}

const PROGRESSION_LABELS: Record<GmProgressionMethod, string> = {
  milestone: "Marcos narrativos (Milestone)",
  xp: "Pontos de Experiência (XP)",
  hybrid: "Híbrido (Marcos + XP)",
};

export function CampaignOverviewPanel({
  campaignId,
  isGm,
  overview,
  joinedMembers,
  initialRosterId,
  onRefresh,
  onNavigate,
}: CampaignOverviewPanelProps) {
  const { profile, progress, currentChapter, counts, roster } = overview;

  const [editingProfile, setEditingProfile] = useState(false);
  const [mode, setMode] = useState(profile.mode);
  const [worldName, setWorldName] = useState(profile.worldName);
  const [rulesVariant, setRulesVariant] = useState(profile.rulesVariant);
  const [progressionMethod, setProgressionMethod] = useState<GmProgressionMethod>(
    profile.progressionMethod,
  );
  const [startingLevel, setStartingLevel] = useState(profile.startingLevel);
  const [currentWhereWeAre, setCurrentWhereWeAre] = useState(profile.currentWhereWeAre);
  const [nextSessionNote, setNextSessionNote] = useState(profile.nextSessionNote);
  const [premisePrivate, setPremisePrivate] = useState(profile.premisePrivate ?? "");

  // Nova pendência narrativa
  const [newHookText, setNewHookText] = useState("");
  const [newHookVisibility, setNewHookVisibility] = useState<GmContentVisibility>("gm-secret");

  // Novo personagem pré-cadastrado (elenco)
  const [showAddRoster, setShowAddRoster] = useState(false);
  const [heroName, setHeroName] = useState("");
  const [playerLabel, setPlayerLabel] = useState("");
  const [heroRace, setHeroRace] = useState("human");
  const [heroClass, setHeroClass] = useState("fighter");
  const [heroLevel, setHeroLevel] = useState(profile.startingLevel || 1);
  const [heroSummary, setHeroSummary] = useState("");
  const [heroNotes, setHeroNotes] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  function startEditProfile() {
    setMode(profile.mode);
    setWorldName(profile.worldName);
    setRulesVariant(profile.rulesVariant);
    setProgressionMethod(profile.progressionMethod);
    setStartingLevel(profile.startingLevel);
    setCurrentWhereWeAre(profile.currentWhereWeAre);
    setNextSessionNote(profile.nextSessionNote);
    setPremisePrivate(profile.premisePrivate ?? "");
    setEditingProfile(true);
    setError(null);
    setFeedback(null);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/overview`, {
        method: "PATCH",
        json: {
          mode,
          worldName: worldName.trim(),
          rulesVariant: rulesVariant.trim() || "D&D 3.5 SRD",
          progressionMethod,
          startingLevel,
          currentWhereWeAre: currentWhereWeAre.trim(),
          nextSessionNote: nextSessionNote.trim(),
          premisePrivate,
          expectedRevision: profile.revision,
        },
      });
      setEditingProfile(false);
      setFeedback("Visão geral da campanha atualizada.");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar perfil da campanha.");
    } finally {
      setBusy(false);
    }
  }

  async function saveHooks(nextHooks: GmNarrativeHook[]) {
    setBusy(true);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/overview`, {
        method: "PATCH",
        json: {
          narrativePending: nextHooks,
          expectedRevision: profile.revision,
        },
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao atualizar pendências.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddHook(e: React.FormEvent) {
    e.preventDefault();
    const text = newHookText.trim();
    if (!text) return;
    const next: GmNarrativeHook[] = [
      ...profile.narrativePending,
      {
        id: `hook-${Date.now().toString(36)}`,
        text,
        resolved: false,
        visibility: newHookVisibility,
      },
    ];
    setNewHookText("");
    await saveHooks(next);
  }

  async function handleCreateRoster(e: React.FormEvent) {
    e.preventDefault();
    if (!heroName.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/roster`, {
        method: "POST",
        json: {
          name: heroName.trim(),
          playerLabel: playerLabel.trim(),
          raceId: heroRace,
          classId: heroClass,
          level: heroLevel,
          publicSummary: heroSummary.trim(),
          privateNotes: heroNotes.trim() || undefined,
        },
      });
      setHeroName("");
      setPlayerLabel("");
      setHeroSummary("");
      setHeroNotes("");
      setShowAddRoster(false);
      setFeedback("Personagem adicionado ao elenco da campanha (sem gerar XP retroativo).");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao cadastrar personagem.");
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveRoster(item: GmRosterHero) {
    setBusy(true);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/roster/${item.id}`, {
        method: "DELETE",
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao arquivar personagem.");
    } finally {
      setBusy(false);
    }
  }

  const pctCompleted =
    progress.totalChapters > 0
      ? Math.round((progress.completed / progress.totalChapters) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-200">
          {feedback}
        </div>
      )}

      {/* Faixa superior: Estado atual + Progresso + Atalhos */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-[#f0c36a]">Onde estamos</h2>
                <span className="rounded-full bg-[#3a2a1c] px-2.5 py-0.5 text-[11px] text-[#e6d7be]">
                  {profile.mode === "resumed" ? "Campanha em andamento" : "Campanha do zero"}
                </span>
                {profile.worldName && (
                  <span className="rounded-full border border-[#d4a054]/40 px-2.5 py-0.5 text-[11px] text-[#f0c36a]">
                    {profile.worldName}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[#8f7b65]">
                {profile.rulesVariant} · {PROGRESSION_LABELS[profile.progressionMethod]} · Nível inicial{" "}
                {profile.startingLevel}
              </p>
            </div>
            {isGm && !editingProfile && (
              <button
                type="button"
                onClick={startEditProfile}
                className="rounded-lg border border-[#d4a054]/50 px-3 py-1.5 text-xs text-[#f0c36a] hover:bg-[#d4a054]/10"
              >
                Editar panorama
              </button>
            )}
          </div>

          {editingProfile ? (
            <form onSubmit={handleSaveProfile} className="space-y-3 border-t border-[#3a2a1c] pt-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                  Origem da campanha
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value as "fresh" | "resumed")}
                    className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                  >
                    <option value="fresh">Criada do zero</option>
                    <option value="resumed">Já estamos jogando (retomada)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                  Mundo / Cenário
                  <input
                    value={worldName}
                    onChange={(e) => setWorldName(e.target.value)}
                    placeholder="Ex.: Terras Cinzentas, Eberron, Mundo Próprio"
                    className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                  Progressão
                  <select
                    value={progressionMethod}
                    onChange={(e) =>
                      setProgressionMethod(e.target.value as GmProgressionMethod)
                    }
                    className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                  >
                    <option value="milestone">Marcos narrativos (Milestone)</option>
                    <option value="xp">Pontos de Experiência (XP)</option>
                    <option value="hybrid">Híbrido</option>
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                    Nível inicial
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={startingLevel}
                      onChange={(e) =>
                        setStartingLevel(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                      }
                      className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                    Regras / Variante
                    <input
                      value={rulesVariant}
                      onChange={(e) => setRulesVariant(e.target.value)}
                      className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                    />
                  </label>
                </div>
              </div>

              <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                Onde estamos agora (resumo público do momento atual)
                <textarea
                  rows={2}
                  value={currentWhereWeAre}
                  onChange={(e) => setCurrentWhereWeAre(e.target.value)}
                  placeholder="Ex.: O grupo chegou ao santuário partido após cruzar o Vale das Cinzas..."
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                Próxima sessão (data prevista / lembrete)
                <input
                  value={nextSessionNote}
                  onChange={(e) => setNextSessionNote(e.target.value)}
                  placeholder="Ex.: Após 10/01/2027 · Investigação do altar"
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                Premissa privada do mestre (nunca visível para jogadores)
                <textarea
                  rows={2}
                  value={premisePrivate}
                  onChange={(e) => setPremisePrivate(e.target.value)}
                  placeholder="Verdades ocultas da campanha, plano do antagonista..."
                  className="rounded-lg border border-purple-900/50 bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
                />
              </label>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-xs text-[#b9a48a]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#c45c26] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                >
                  {busy ? "Salvando..." : "Salvar panorama"}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              {currentChapter ? (
                <div className="rounded-xl border border-[#d4a054]/40 bg-[#18110d] p-3.5">
                  <p className="text-[11px] uppercase tracking-wider text-[#d4a054]">
                    Capítulo atual · Cap. {currentChapter.chapterNumber}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-[#f3e6d0]">
                    {currentChapter.title}
                  </p>
                  {currentChapter.objective && (
                    <p className="mt-1 text-xs text-[#b9a48a]">{currentChapter.objective}</p>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[#3a2a1c] bg-[#18110d] p-3.5 text-xs text-[#8f7b65]">
                  Nenhum capítulo marcado como atual ainda.{" "}
                  {isGm && (
                    <button
                      type="button"
                      onClick={() => onNavigate("chapters")}
                      className="text-[#f0c36a] underline"
                    >
                      Organizar capítulos →
                    </button>
                  )}
                </div>
              )}

              {profile.currentWhereWeAre && (
                <p className="text-sm leading-relaxed text-[#e6d7be]">
                  {profile.currentWhereWeAre}
                </p>
              )}

              {profile.nextSessionNote && (
                <p className="text-xs text-emerald-300">
                  Próxima sessão: <strong>{profile.nextSessionNote}</strong>
                </p>
              )}

              {isGm && profile.premisePrivate && (
                <div className="rounded-xl border border-purple-900/50 bg-purple-950/20 p-3 text-xs text-purple-200">
                  <span className="font-semibold text-purple-300">[Premissa privada GM] </span>
                  {profile.premisePrivate}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Card de Progresso e Atalhos */}
        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[#f0c36a]">Progresso & Números</h3>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[#b9a48a]">
                <span>Capítulos concluídos</span>
                <strong className="text-[#f3e6d0]">
                  {progress.completed}/{progress.totalChapters} ({pctCompleted}%)
                </strong>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#140f0c]">
                <div
                  className="h-full bg-[#c45c26] transition-all"
                  style={{ width: `${pctCompleted}%` }}
                />
              </div>
              <p className="text-[11px] text-[#8f7b65]">
                {progress.inProgress} em andamento · {progress.notStarted} não começado(s)
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-[#3a2a1c] bg-[#16100c] p-2">
                <p className="text-[10px] text-[#8f7b65]">NPCs / Locais</p>
                <p className="font-semibold text-[#f3e6d0]">
                  {counts.npcs} / {counts.locations}
                </p>
              </div>
              <div className="rounded-lg border border-[#3a2a1c] bg-[#16100c] p-2">
                <p className="text-[10px] text-[#8f7b65]">Diário / Recaps</p>
                <p className="font-semibold text-[#f3e6d0]">{counts.entries}</p>
              </div>
              {isGm && (
                <>
                  <div className="rounded-lg border border-[#3a2a1c] bg-[#16100c] p-2">
                    <p className="text-[10px] text-[#8f7b65]">Encontros / Vilões</p>
                    <p className="font-semibold text-[#f3e6d0]">
                      {counts.encounters} / {counts.creatures}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#3a2a1c] bg-[#16100c] p-2">
                    <p className="text-[10px] text-[#8f7b65]">Sessões</p>
                    <p className="font-semibold text-[#f3e6d0]">{counts.sessions}</p>
                  </div>
                </>
              )}
            </div>
          </div>

          {isGm && (
            <div className="flex flex-wrap gap-1.5 border-t border-[#3a2a1c] pt-3">
              <button
                type="button"
                onClick={() => onNavigate("sessions")}
                className="rounded-lg bg-[#c45c26] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#d9692f]"
              >
                Abrir sessão
              </button>
              <button
                type="button"
                onClick={() => onNavigate("import")}
                className="rounded-lg border border-[#d4a054]/60 px-3 py-1.5 text-xs text-[#f0c36a] hover:bg-[#d4a054]/10"
              >
                Importar histórico
              </button>
              <button
                type="button"
                onClick={() => onNavigate("chapters")}
                className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-xs text-[#b9a48a] hover:text-[#f3e6d0]"
              >
                Capítulos
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Pendências narrativas + Elenco da Campanha */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Pendências narrativas */}
        <section className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5">
          <h3 className="text-base font-semibold text-[#f0c36a]">
            Pendências narrativas & Ganchos ({profile.narrativePending.length})
          </h3>
          {isGm && (
            <form onSubmit={handleAddHook} className="flex flex-wrap gap-2">
              <input
                value={newHookText}
                onChange={(e) => setNewHookText(e.target.value)}
                placeholder="Ex.: Quem roubou a relíquia da capela?"
                className="min-w-0 flex-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-xs text-[#f3e6d0]"
              />
              <select
                value={newHookVisibility}
                onChange={(e) => setNewHookVisibility(e.target.value as GmContentVisibility)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
              >
                <option value="gm-secret">Só GM</option>
                <option value="public">Público</option>
              </select>
              <button
                type="submit"
                disabled={busy || !newHookText.trim()}
                className="rounded-lg bg-[#3a2a1c] px-3 py-1.5 text-xs font-medium text-[#f0c36a] hover:bg-[#4e3824] disabled:opacity-50"
              >
                + Adicionar
              </button>
            </form>
          )}

          {profile.narrativePending.length === 0 ? (
            <p className="text-xs text-[#8f7b65]">
              Nenhuma pendência narrativa registrada ainda.
            </p>
          ) : (
            <ul className="space-y-2">
              {profile.narrativePending.map((hook) => (
                <li
                  key={hook.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-2.5 text-xs"
                >
                  <label className="flex items-start gap-2">
                    {isGm && (
                      <input
                        type="checkbox"
                        checked={hook.resolved}
                        disabled={busy}
                        onChange={() =>
                          void saveHooks(
                            profile.narrativePending.map((h) =>
                              h.id === hook.id ? { ...h, resolved: !h.resolved } : h,
                            ),
                          )
                        }
                        className="mt-0.5 accent-[#c45c26]"
                      />
                    )}
                    <span
                      className={
                        hook.resolved ? "text-[#8f7b65] line-through" : "text-[#e6d7be]"
                      }
                    >
                      {hook.text}
                    </span>
                  </label>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {isGm && hook.visibility === "gm-secret" && (
                      <span className="rounded bg-purple-950/70 px-1.5 py-0.5 text-[10px] text-purple-200">
                        GM
                      </span>
                    )}
                    {isGm && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void saveHooks(
                            profile.narrativePending.filter((h) => h.id !== hook.id),
                          )
                        }
                        className="text-[11px] text-red-300 hover:text-red-200"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Elenco real + pré-cadastrado */}
        <section className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-[#f0c36a]">
                Elenco da Campanha ({joinedMembers.filter((m) => m.hero).length + roster.length})
              </h3>
              <p className="text-[11px] text-[#8f7b65]">
                Pré-cadastre o grupo atual antes mesmo dos jogadores aceitarem o convite.
              </p>
            </div>
            {isGm && (
              <button
                type="button"
                onClick={() => setShowAddRoster((v) => !v)}
                className="rounded-lg border border-[#d4a054]/60 px-2.5 py-1.5 text-xs text-[#f0c36a] hover:bg-[#d4a054]/10"
              >
                {showAddRoster ? "Fechar" : "+ Pré-cadastrar herói"}
              </button>
            )}
          </div>

          {isGm && showAddRoster && (
            <form
              onSubmit={handleCreateRoster}
              className="space-y-2.5 rounded-xl border border-[#d4a054]/40 bg-[#18110d] p-3.5 text-xs"
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  required
                  minLength={2}
                  value={heroName}
                  onChange={(e) => setHeroName(e.target.value)}
                  placeholder="Nome do personagem *"
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                />
                <input
                  value={playerLabel}
                  onChange={(e) => setPlayerLabel(e.target.value)}
                  placeholder="Jogador (opcional, ex.: Ana)"
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={heroRace}
                  onChange={(e) => setHeroRace(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                >
                  {RACES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <select
                  value={heroClass}
                  onChange={(e) => setHeroClass(e.target.value)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                >
                  {CLASSES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={heroLevel}
                  onChange={(e) =>
                    setHeroLevel(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                  }
                  placeholder="Nv"
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-xs text-[#f3e6d0]"
                />
              </div>
              <input
                value={heroSummary}
                onChange={(e) => setHeroSummary(e.target.value)}
                placeholder="Resumo público / estado atual (opcional)"
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
              />
              <input
                value={heroNotes}
                onChange={(e) => setHeroNotes(e.target.value)}
                placeholder="Notas privadas do mestre sobre este herói (opcional)"
                className="w-full rounded-lg border border-purple-900/50 bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                >
                  Salvar no elenco
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2">
            {joinedMembers
              .filter((m) => m.hero)
              .map((m) => (
                <div
                  key={`joined-${m.userId}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-emerald-900/50 bg-[#18110d] p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#f3e6d0]">
                      {m.hero!.name}{" "}
                      <span className="rounded bg-emerald-950 px-1.5 py-0.5 text-[10px] text-emerald-300">
                        Conectado ({m.alias})
                      </span>
                    </p>
                    <p className="text-[11px] text-[#b9a48a]">
                      {m.hero!.classId} · Nv {m.hero!.level} · PV {m.hero!.vitals.currentHp}/
                      {m.hero!.vitals.maxHpSnapshot ?? "?"}
                    </p>
                  </div>
                </div>
              ))}

            {roster.map((item) => (
              <div
                key={item.id}
                className={`flex items-start justify-between gap-2 rounded-xl border p-3 text-xs ${
                  initialRosterId === item.id
                    ? "border-[#d4a054] bg-[#2a1d14] ring-1 ring-[#d4a054]/50"
                    : "border-[#3a2a1c] bg-[#18110d]"
                }`}
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#f3e6d0]">
                    {item.name}{" "}
                    <span className="rounded bg-[#3a2a1c] px-1.5 py-0.5 text-[10px] text-[#f0c36a]">
                      {item.playerLabel ? `Elenco · ${item.playerLabel}` : "Pré-cadastrado"}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#b9a48a]">
                    {item.raceId} · {item.classId} · Nv {item.level} · PV{" "}
                    {item.vitals.currentHp}/{item.vitals.maxHpSnapshot ?? "?"}
                  </p>
                  {item.publicSummary && (
                    <p className="text-[11px] text-[#8f7b65]">{item.publicSummary}</p>
                  )}
                  {isGm && item.privateNotes && (
                    <p className="text-[11px] italic text-purple-300">
                      [GM] {item.privateNotes}
                    </p>
                  )}
                </div>
                {isGm && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleArchiveRoster(item)}
                    className="rounded border border-[#3a2a1c] px-2 py-1 text-[10px] text-[#b9a48a] hover:border-red-700/60 hover:text-red-300"
                  >
                    Arquivar
                  </button>
                )}
              </div>
            ))}

            {joinedMembers.filter((m) => m.hero).length === 0 && roster.length === 0 && (
              <p className="text-xs text-[#8f7b65]">
                Nenhum herói cadastrado ainda. Gere um convite em Sessões & Grupo ou pré-cadastre o
                elenco acima.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
