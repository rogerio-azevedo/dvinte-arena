"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  fetchCompanionEquipmentBundle,
  runCompanionEquipmentClientAction,
  type CompanionEquipmentActionResponse,
} from "@/lib/client/companion-equipment";
import { formatCp } from "@/lib/game/shop";
import { SIZE_LABEL_PT } from "@/lib/rules/physical";
import {
  listCompanionBardingCatalogForSpecies,
  listCompanionSlotPoliciesForSpecies,
  projectCompanionBardingComparison,
  type CompanionArmorCategory,
  type CompanionBardingCatalogEntry,
  type CompanionEquipmentComparisonMetric,
  type CompanionEquipmentSheetInput,
  type CompanionInventoryInstance,
} from "@/lib/rules/companion-equipment";
import type {
  CompanionEquipmentBundleView,
  CompanionEquipmentCommand,
  CompanionEquipmentOperationQuoteResult,
} from "@/lib/server/companions/equipment";
import type { ProjectedCompanionView } from "@/lib/server/companions/store";

type DrawerTab = "equipment" | "backpack" | "shop";
type CategoryFilter = "all" | CompanionArmorCategory;
type QualityFilter = "all" | "zero-acp" | "masterwork" | "mithral" | "dragonhide";

const ABILITY_LABELS: Record<string, string> = {
  link: "Elo (+4 Adestrar, ação livre)",
  "share-spells": "Compartilhar Magias (5 pés)",
  evasion: "Evasão",
  devotion: "Devoção (+4 vs Encantamento)",
  multiattack: "Ataque Múltiplo",
  "improved-evasion": "Evasão Aprimorada",
};

const CATEGORY_LABEL_PT: Record<CompanionArmorCategory, string> = {
  light: "Leve",
  medium: "Média",
  heavy: "Pesada",
};

const LOAD_LABEL_PT: Record<string, string> = {
  light: "Leve",
  medium: "Média",
  heavy: "Pesada",
  overloaded: "Sobrecarga",
};

function formatSigned(val: number): string {
  return val >= 0 ? `+${val}` : `${val}`;
}

function sentimentClass(sentiment: CompanionEquipmentComparisonMetric["sentiment"]): string {
  if (sentiment === "gain") return "text-emerald-300";
  if (sentiment === "loss") return "text-red-300";
  return "text-amber-100/80";
}

function buildFallbackSheetInput(view: ProjectedCompanionView): CompanionEquipmentSheetInput {
  const eff = view.equipmentEffects;
  return {
    speciesId: view.speciesId,
    size: view.size,
    totalHd: view.totalHd,
    abilities: { ...view.abilities },
    naturalArmor: view.naturalArmor,
    bab: view.bab,
    speed: eff.baseSpeed,
    ...(eff.baseFlySpeed > 0 ? { flySpeed: eff.baseFlySpeed } : {}),
    feats: [...view.feats],
    specialAbilities: [...view.specialAbilities],
    attacks: view.attacks.map((a) => ({
      id: a.id,
      name: a.name,
      kind: "natural" as const,
      damage: a.damage,
      damageType: "slashing" as const,
      critRange: 20,
      critMultiplier: 2,
      rangeIncrement: 0,
      reachFeet: view.reachFeet,
      attackBonus: a.naturalRole === "secondary" ? -5 : 0,
      damageBonus: 0,
      ...(a.naturalRole === "primary" || a.naturalRole === "secondary"
        ? { naturalRole: a.naturalRole }
        : {}),
    })),
  };
}

export interface CompanionSheetDrawerProps {
  open: boolean;
  onClose: () => void;
  companion: ProjectedCompanionView;
  initialBundle?: CompanionEquipmentBundleView | null;
  onRefreshBundle?: () => Promise<CompanionEquipmentBundleView>;
  onRunAction?: (
    command: CompanionEquipmentCommand,
  ) => Promise<CompanionEquipmentActionResponse>;
  onCompanionUpdated?: (next: ProjectedCompanionView) => void;
  onOwnerEconomyChanged?: () => void;
}

export function CompanionSheetDrawer({
  open,
  onClose,
  companion,
  initialBundle,
  onRefreshBundle,
  onRunAction,
  onCompanionUpdated,
  onOwnerEconomyChanged,
}: CompanionSheetDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>("equipment");
  const [liveBundle, setLiveBundle] = useState<CompanionEquipmentBundleView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const bundle =
    liveBundle && liveBundle.companion.id === companion.id
      ? liveBundle
      : (initialBundle ?? null);
  const loading = open && !bundle && !error;

  // Filtros da Loja (priorizando leves / ACP 0 / Mithral / Obra-prima no Fleshraker)
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [qualityFilter, setQualityFilter] = useState<QualityFilter>("all");
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);

  // Confirmação explícita de compra e venda (nenhuma ação automática antes do clique!)
  const [pendingBuyQuote, setPendingBuyQuote] = useState<{
    entry: CompanionBardingCatalogEntry;
    quote: CompanionEquipmentOperationQuoteResult;
  } | null>(null);
  const [pendingSellInstance, setPendingSellInstance] = useState<{
    instance: CompanionInventoryInstance;
    refundCp: number;
    ownerCopperAfter: number;
  } | null>(null);
  const [previewBackpackId, setPreviewBackpackId] = useState<string | null>(null);

  const onRefreshBundleRef = useRef(onRefreshBundle);
  const onCompanionUpdatedRef = useRef(onCompanionUpdated);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onRefreshBundleRef.current = onRefreshBundle;
    onCompanionUpdatedRef.current = onCompanionUpdated;
    onCloseRef.current = onClose;
  }, [onRefreshBundle, onCompanionUpdated, onClose]);

  useEffect(() => {
    if (!open || initialBundle) return;
    let cancelled = false;
    const loader = onRefreshBundleRef.current ?? (() => fetchCompanionEquipmentBundle(companion.id));
    loader()
      .then((data) => {
        if (cancelled) return;
        setLiveBundle(data);
        setError(null);
        onCompanionUpdatedRef.current?.(data.companion);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível carregar os dados de equipamento do companheiro.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [open, companion.id, initialBundle]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const activeView = bundle?.companion ?? companion;
  const effects = bundle?.effects ?? activeView.equipmentEffects;
  const catalog = useMemo(
    () => bundle?.catalog ?? listCompanionBardingCatalogForSpecies(activeView.speciesId),
    [bundle?.catalog, activeView.speciesId],
  );
  const slotPolicies = useMemo(
    () => bundle?.slotPolicies ?? listCompanionSlotPoliciesForSpecies(activeView.speciesId),
    [bundle?.slotPolicies, activeView.speciesId],
  );
  const instances = useMemo(
    () => activeView.equipment?.instances ?? [],
    [activeView.equipment],
  );
  const equippedArmorId = activeView.equipment?.equippedSlots?.armor;
  const ownerCopper = bundle?.ownerCopper ?? 0;
  const canMutate = bundle?.canMutate ?? false;
  const mutationBlockedReasonPt =
    bundle?.mutationBlockedReasonPt ??
    (loading ? "Carregando permissões do host..." : "Operações de alteração indisponíveis neste host.");

  const filteredCatalog = useMemo(() => {
    return catalog.filter((item) => {
      if (categoryFilter !== "all" && item.effectiveCategory !== categoryFilter) return false;
      if (qualityFilter === "zero-acp" && item.checkPenalty < 0) return false;
      if (qualityFilter === "masterwork" && (!item.masterwork || item.materialId !== "standard")) {
        return false;
      }
      if (qualityFilter === "mithral" && item.materialId !== "mithral") return false;
      if (qualityFilter === "dragonhide" && item.materialId !== "dragonhide") return false;
      return true;
    });
  }, [catalog, categoryFilter, qualityFilter]);

  const selectedShopItem = useMemo(
    () =>
      filteredCatalog.find((item) => item.id === selectedShopId) ??
      filteredCatalog[0] ??
      null,
    [filteredCatalog, selectedShopId],
  );

  const sheetInput = useMemo(() => buildFallbackSheetInput(activeView), [activeView]);

  const shopComparison = useMemo(() => {
    if (!selectedShopItem) return null;
    return projectCompanionBardingComparison({
      sheetInput,
      currentBarding: effects.barding,
      candidateBarding: selectedShopItem,
      currentSource: effects.bardingSource,
      ownerCopperBefore: ownerCopper,
      priceCp: selectedShopItem.priceCp,
    });
  }, [selectedShopItem, sheetInput, effects.barding, effects.bardingSource, ownerCopper]);

  const previewBackpackItem = useMemo(
    () => instances.find((i) => i.instanceId === previewBackpackId) ?? null,
    [instances, previewBackpackId],
  );

  const backpackComparison = useMemo(() => {
    if (!previewBackpackItem) return null;
    return projectCompanionBardingComparison({
      sheetInput,
      currentBarding: effects.barding,
      candidateBarding: previewBackpackItem.resolved,
      currentSource: effects.bardingSource,
    });
  }, [previewBackpackItem, sheetInput, effects.barding, effects.bardingSource]);

  if (!open) return null;

  const execAction = onRunAction ?? ((cmd: CompanionEquipmentCommand) =>
    runCompanionEquipmentClientAction(activeView.id, cmd));

  async function handleRequestBuyQuote(entry: CompanionBardingCatalogEntry) {
    if (!canMutate || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await execAction({
        action: "quote-buy",
        baseArmorId: entry.baseArmorId,
        size: entry.size,
        masterwork: entry.masterwork,
        materialId: entry.materialId,
      });
      setLiveBundle(res);
      if (res.quote) {
        setPendingBuyQuote({ entry, quote: res.quote });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível cotar a compra.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmBuy() {
    if (!pendingBuyQuote || !canMutate || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const { entry } = pendingBuyQuote;
    const key = `comp-buy-${activeView.id}-${entry.id}-${Date.now()}`;
    try {
      const res = await execAction({
        action: "buy",
        baseArmorId: entry.baseArmorId,
        size: entry.size,
        masterwork: entry.masterwork,
        materialId: entry.materialId,
        idempotencyKey: key,
        expectedOwnerRevision: bundle?.ownerRevision,
        expectedCompanionRevision: bundle?.companionRevision,
      });
      setLiveBundle(res);
      onCompanionUpdated?.(res.companion);
      onOwnerEconomyChanged?.();
      setPendingBuyQuote(null);
      setNotice(
        `Compra concluída: ${entry.namePt} adicionada à mochila de ${activeView.name} (pago pelo saldo do dono).`,
      );
      setTab("backpack");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao concluir compra.");
    } finally {
      setBusy(false);
    }
  }

  async function handleEquip(instanceId: string) {
    if (!canMutate || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await execAction({
        action: "equip",
        instanceId,
        expectedOwnerRevision: bundle?.ownerRevision,
        expectedCompanionRevision: bundle?.companionRevision,
      });
      setLiveBundle(res);
      onCompanionUpdated?.(res.companion);
      setPreviewBackpackId(null);
      setNotice("Barda equipada no companheiro. CA e penalidades recalculadas.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao equipar barda.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUnequip() {
    if (!canMutate || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await execAction({
        action: "unequip",
        slot: "armor",
        expectedOwnerRevision: bundle?.ownerRevision,
        expectedCompanionRevision: bundle?.companionRevision,
      });
      setLiveBundle(res);
      onCompanionUpdated?.(res.companion);
      setNotice("Barda removida e devolvida à mochila do companheiro.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao desequipar barda.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestSellQuote(instance: CompanionInventoryInstance) {
    if (!canMutate || busy || !instance.sellable) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await execAction({
        action: "quote-sell",
        instanceId: instance.instanceId,
      });
      setLiveBundle(res);
      if (res.quote && res.quote.refundCp !== undefined) {
        setPendingSellInstance({
          instance,
          refundCp: res.quote.refundCp,
          ownerCopperAfter: res.quote.ownerCopperAfter,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao cotar revenda.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmSell() {
    if (!pendingSellInstance || !canMutate || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const { instance, refundCp } = pendingSellInstance;
    const key = `comp-sell-${activeView.id}-${instance.instanceId}-${Date.now()}`;
    try {
      const res = await execAction({
        action: "sell",
        instanceId: instance.instanceId,
        idempotencyKey: key,
        expectedOwnerRevision: bundle?.ownerRevision,
        expectedCompanionRevision: bundle?.companionRevision,
      });
      setLiveBundle(res);
      onCompanionUpdated?.(res.companion);
      onOwnerEconomyChanged?.();
      setPendingSellInstance(null);
      setNotice(
        `Venda concluída: ${formatCp(refundCp)} creditados ao saldo do dono (${instance.resolved.namePt}).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao concluir venda.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-[1px]"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Ficha do companheiro animal: ${activeView.name}`}
        className="flex h-full w-full max-w-2xl flex-col overflow-y-auto border-l border-amber-500/35 bg-[#19130e] p-4 text-sm text-[#f4e4ce] shadow-2xl sm:p-5"
      >
        {/* Cabeçalho */}
        <header className="flex flex-wrap items-start justify-between gap-2 border-b border-amber-500/25 pb-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-300/90">
              Ficha do Companheiro · Barda Isolada (≠ Forma Selvagem do dono)
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-[#fff3de]">
              {activeView.name}
            </h2>
            <p className="text-xs text-amber-200/85">
              {activeView.speciesLabelPt} · {SIZE_LABEL_PT[activeView.size]} · {activeView.totalHd}{" "}
              DV · Druida efetivo {activeView.effectiveDruidLevel} · Token{" "}
              <span className="font-mono text-amber-200">{activeView.miniId}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                activeView.status === "dead"
                  ? "border border-red-500/50 bg-red-950/70 text-red-200"
                  : "border border-emerald-500/45 bg-emerald-950/60 text-emerald-200"
              }`}
            >
              {activeView.status === "dead"
                ? "Morto"
                : `PV ${activeView.currentHp}/${activeView.maxHp}`}
            </span>
            {bundle?.hostSupport && (
              <span className="rounded-full border border-amber-500/40 bg-amber-950/50 px-2 py-0.5 text-[11px] text-amber-200">
                {bundle.hostSupport.status === "partial"
                  ? "Suporte parcial"
                  : bundle.hostSupport.status === "verified"
                    ? "Homologado"
                    : "Somente consulta"}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar ficha do companheiro"
              className="rounded-lg border border-amber-500/35 bg-black/35 px-2.5 py-1 text-xs font-semibold text-amber-100 hover:bg-amber-950/60"
            >
              Fechar
            </button>
          </div>
        </header>

        {/* Bloco principal da ficha */}
        <section
          aria-label="Resumo mecânico do companheiro"
          className="mt-3 space-y-2.5 rounded-xl border border-amber-500/20 bg-black/25 p-3"
        >
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div className="rounded-lg border border-amber-500/20 bg-[#140f0b] p-2">
              <span className="block text-[10px] uppercase text-amber-300/75">
                CA / Toque / Surp
              </span>
              <span className="font-bold text-[#fff1db]">
                {effects.ac.totalAc} / {effects.ac.touchAc} / {effects.ac.flatFootedAc}
              </span>
              <span className="block text-[10px] text-amber-200/75">
                Arm +{effects.ac.armorBonus} · Nat +{effects.ac.naturalArmor} · DES +
                {effects.ac.dexApplied}
              </span>
            </div>
            <div className="rounded-lg border border-amber-500/20 bg-[#140f0b] p-2">
              <span className="block text-[10px] uppercase text-amber-300/75">
                BBA · Deslocamento
              </span>
              <span className="font-bold text-[#fff1db]">
                +{activeView.bab} · {effects.effectiveSpeed} pés
              </span>
              {effects.baseFlySpeed > 0 && (
                <span className="block text-[10px] text-amber-200/75">
                  Voo: {effects.effectiveFlySpeed} pés
                </span>
              )}
            </div>
            <div className="rounded-lg border border-amber-500/20 bg-[#140f0b] p-2">
              <span className="block text-[10px] uppercase text-amber-300/75">
                Resistências · Evasão
              </span>
              <span className="font-bold text-[#fff1db]">
                F +{activeView.saves.fort} · R +{activeView.saves.ref} · V +{activeView.saves.will}
              </span>
              <span
                className={`block text-[10px] ${
                  effects.evasionBase
                    ? effects.evasionActive
                      ? "text-emerald-300"
                      : "text-red-300"
                    : "text-amber-200/70"
                }`}
              >
                {effects.evasionBase
                  ? effects.evasionActive
                    ? "Evasão ativa"
                    : "Evasão desativada"
                  : "Sem Evasão"}
              </span>
            </div>
            <div className="rounded-lg border border-amber-500/20 bg-[#140f0b] p-2">
              <span className="block text-[10px] uppercase text-amber-300/75">
                ACP · Ataque · Carga
              </span>
              <span className="font-bold text-[#fff1db]">
                ACP {effects.effectiveArmorCheckPenalty} · Atq {formatSigned(effects.attackRollPenalty)}
              </span>
              <span className="block text-[10px] text-amber-200/75">
                {effects.encumbrance.carriedWeightLb}/{effects.encumbrance.capacity.lightMaxLb} lb (
                {LOAD_LABEL_PT[effects.encumbrance.loadCategory] ?? effects.encumbrance.loadCategory})
              </span>
            </div>
          </div>

          <p className="text-xs text-amber-100/90">
            FOR {activeView.abilities.str} · DES {activeView.abilities.dex} · CON{" "}
            {activeView.abilities.con} · INT {activeView.abilities.int} · SAB{" "}
            {activeView.abilities.wis} · CAR {activeView.abilities.cha}
            {effects.effectiveMaxDex !== null ? ` · DES máx. +${effects.effectiveMaxDex}` : ""}
          </p>

          <div className="text-xs">
            <span className="font-semibold text-amber-300/90">Ataques naturais: </span>
            {effects.attacks
              .map(
                (a) =>
                  `${a.name} ${formatSigned(a.effectiveAttackBonus)} (${a.damage})`,
              )
              .join(" · ")}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {activeView.specialAbilities.map((ab) => (
              <span
                key={ab}
                className="rounded-full border border-emerald-500/35 bg-emerald-950/50 px-2 py-0.5 text-[11px] text-emerald-200"
              >
                {ABILITY_LABELS[ab] ?? ab}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-1 text-[11px] text-amber-100/80 sm:grid-cols-2">
            <div>
              <span className="font-semibold text-amber-300/90">
                Talentos ({activeView.feats.length}/{activeView.maxFeats} DV):{" "}
              </span>
              {activeView.feats.join(", ") || "Nenhum"}
            </div>
            <div>
              <span className="font-semibold text-amber-300/90">Truques: </span>
              {[...activeView.knownTricks, ...activeView.bonusTricks].join(", ") || "Nenhum"}
            </div>
            {Object.keys(activeView.skillRanks).length > 0 && (
              <div className="sm:col-span-2">
                <span className="font-semibold text-amber-300/90">Perícias (graduações): </span>
                {Object.entries(activeView.skillRanks)
                  .map(([k, v]) => `${k} ${v}`)
                  .join(" · ")}
              </div>
            )}
          </div>
        </section>

        {/* Avisos de erro / sucesso / bloqueio */}
        {error && (
          <p
            role="alert"
            className="mt-2.5 rounded-lg border border-red-500/45 bg-red-950/45 px-3 py-2 text-xs text-red-200"
          >
            {error}
          </p>
        )}
        {notice && (
          <p
            role="status"
            className="mt-2.5 rounded-lg border border-emerald-500/45 bg-emerald-950/45 px-3 py-2 text-xs text-emerald-200"
          >
            {notice}
          </p>
        )}
        {!canMutate && (
          <p className="mt-2.5 rounded-lg border border-amber-500/35 bg-amber-950/35 px-3 py-2 text-xs text-amber-200">
            {mutationBlockedReasonPt}
          </p>
        )}

        {/* Abas Equipamento / Mochila / Loja */}
        <div
          role="tablist"
          aria-label="Abas de equipamento do companheiro"
          className="mt-3 flex gap-1.5 border-b border-amber-500/20 pb-2"
        >
          {(
            [
              ["equipment", "Equipamento"],
              ["backpack", `Mochila (${instances.length})`],
              ["shop", "Loja de Bardas"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => {
                setTab(id);
                setPendingBuyQuote(null);
                setPendingSellInstance(null);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === id
                  ? "bg-amber-600 text-black"
                  : "border border-amber-500/25 bg-black/30 text-amber-200 hover:bg-amber-950/50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* ABA 1: EQUIPAMENTO */}
        {tab === "equipment" && (
          <section className="mt-3 space-y-3" aria-label="Equipamento do companheiro">
            <div className="rounded-xl border border-amber-500/30 bg-black/30 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-amber-300/80">
                    Espaço Homologado · Barda (Armadura de animal)
                  </p>
                  {effects.barding ? (
                    <>
                      <h3 className="text-sm font-bold text-[#fff1db]">
                        {effects.barding.namePt}
                      </h3>
                      <p className="text-xs text-amber-100/85">
                        +{effects.barding.armorBonus} CA · DES máx.{" "}
                        {effects.barding.maxDex === null ? "—" : `+${effects.barding.maxDex}`} · ACP{" "}
                        {effects.barding.checkPenalty} ·{" "}
                        {CATEGORY_LABEL_PT[effects.barding.effectiveCategory]} ·{" "}
                        {effects.barding.weightLb} lb.
                      </p>
                      {effects.bardingSource === "legacy-readonly" && (
                        <span className="mt-1 inline-block rounded border border-amber-500/40 bg-amber-950/60 px-2 py-0.5 text-[10px] text-amber-200">
                          Legado (somente leitura · não vendável)
                        </span>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-amber-100/75">
                      Nenhuma barda equipada. Compre na aba Loja ou equipe pela Mochila.
                    </p>
                  )}
                </div>

                {effects.barding && effects.bardingSource === "instance" && (
                  <button
                    type="button"
                    disabled={!canMutate || busy}
                    onClick={() => void handleUnequip()}
                    className="rounded-lg border border-amber-500/45 bg-amber-950/50 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-900/60 disabled:opacity-40"
                  >
                    Desequipar
                  </button>
                )}
              </div>
            </div>

            {/* Política de slots transparente */}
            <div className="rounded-xl border border-amber-500/20 bg-black/20 p-3 text-xs">
              <p className="font-semibold text-amber-300/90">
                Espaços avaliados para {activeView.speciesLabelPt}
              </p>
              <ul className="mt-1.5 space-y-1 text-[11px] text-amber-100/80">
                {slotPolicies
                  .filter((p) => p.slot === "armor" || p.slot === "neck" || p.slot === "shield" || p.slot === "weapon")
                  .map((p) => (
                    <li key={p.slot} className="flex flex-wrap items-center justify-between gap-1">
                      <span>
                        <strong>{p.labelPt}:</strong> {p.reasonPt}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          p.enabledInCurrentSlice
                            ? "bg-emerald-950/70 text-emerald-300"
                            : p.status === "planned-not-enabled"
                              ? "bg-amber-950/70 text-amber-200"
                              : "bg-red-950/70 text-red-300"
                        }`}
                      >
                        {p.enabledInCurrentSlice
                          ? "Ativo"
                          : p.status === "planned-not-enabled"
                            ? "Fatia futura"
                            : "Proibido"}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>

            {activeView.warningsPt.length > 0 && (
              <ul className="space-y-1 rounded-lg border border-amber-500/25 bg-amber-950/25 p-2.5 text-[11px] text-amber-200/90">
                {activeView.warningsPt.map((w, idx) => (
                  <li key={idx}>• {w}</li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* ABA 2: MOCHILA */}
        {tab === "backpack" && (
          <section className="mt-3 space-y-3" aria-label="Mochila do companheiro">
            {instances.length === 0 ? (
              <p className="rounded-xl border border-amber-500/20 bg-black/25 p-4 text-xs text-amber-100/75">
                A mochila de {activeView.name} está vazia. Use a aba Loja de Bardas para comprar com o
                saldo do dono.
              </p>
            ) : (
              <div className="space-y-2">
                {instances.map((inst) => {
                  const isEquipped = equippedArmorId === inst.instanceId;
                  return (
                    <div
                      key={inst.instanceId}
                      className="rounded-xl border border-amber-500/25 bg-black/30 p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[#fff1db]">
                              {inst.resolved.namePt}
                            </span>
                            {isEquipped && (
                              <span className="rounded-full bg-emerald-950/75 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                Equipada
                              </span>
                            )}
                            {!inst.sellable && (
                              <span className="rounded-full bg-amber-950/75 px-2 py-0.5 text-[10px] text-amber-200">
                                Não vendável
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-amber-100/80">
                            +{inst.resolved.armorBonus} CA · DES máx.{" "}
                            {inst.resolved.maxDex === null ? "—" : `+${inst.resolved.maxDex}`} · ACP{" "}
                            {inst.resolved.checkPenalty} ·{" "}
                            {CATEGORY_LABEL_PT[inst.resolved.effectiveCategory]} ·{" "}
                            {inst.resolved.weightLb} lb.
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {!isEquipped ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewBackpackId((prev) =>
                                    prev === inst.instanceId ? null : inst.instanceId,
                                  )
                                }
                                className="rounded-lg border border-amber-500/35 bg-black/35 px-2.5 py-1 text-xs text-amber-200 hover:bg-amber-950/50"
                              >
                                Previsão
                              </button>
                              <button
                                type="button"
                                disabled={!canMutate || busy}
                                onClick={() => void handleEquip(inst.instanceId)}
                                className="rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-40"
                              >
                                Equipar
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={!canMutate || busy}
                              onClick={() => void handleUnequip()}
                              className="rounded-lg border border-amber-500/45 bg-amber-950/50 px-2.5 py-1 text-xs font-semibold text-amber-100 hover:bg-amber-900/60 disabled:opacity-40"
                            >
                              Desequipar
                            </button>
                          )}

                          {inst.sellable && inst.origin !== "legacy-readonly" && (
                            <button
                              type="button"
                              disabled={!canMutate || busy}
                              onClick={() => void handleRequestSellQuote(inst)}
                              className="rounded-lg border border-red-500/40 bg-red-950/40 px-2.5 py-1 text-xs font-semibold text-red-200 hover:bg-red-900/50 disabled:opacity-40"
                            >
                              Vender
                            </button>
                          )}
                        </div>
                      </div>

                      {previewBackpackId === inst.instanceId && backpackComparison && (
                        <div className="mt-2.5 rounded-lg border border-amber-500/20 bg-[#140f0b] p-2.5 text-[11px]">
                          <p className="font-semibold text-amber-300">Previsão ao equipar</p>
                          <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                            {backpackComparison.metrics.map((m) => (
                              <div key={m.id} className="rounded bg-black/35 px-2 py-1">
                                <span className="block text-[10px] text-amber-200/70">
                                  {m.labelPt}
                                </span>
                                <span className={`font-semibold ${sentimentClass(m.sentiment)}`}>
                                  {m.formattedFromPt} → {m.formattedToPt}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Confirmação explícita de venda */}
            {pendingSellInstance && (
              <div
                role="region"
                aria-label="Confirmação de venda"
                className="rounded-xl border border-red-500/45 bg-red-950/35 p-3 text-xs"
              >
                <p className="font-bold text-red-100">
                  Confirmar venda de {pendingSellInstance.instance.resolved.namePt}?
                </p>
                <p className="mt-1 text-red-100/90">
                  Valor de revenda (50%):{" "}
                  <strong>{formatCp(pendingSellInstance.refundCp)}</strong> creditados no saldo do
                  dono (saldo após venda:{" "}
                  <strong>{formatCp(pendingSellInstance.ownerCopperAfter)}</strong>).
                </p>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirmSell()}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-40"
                  >
                    Confirmar venda ({formatCp(pendingSellInstance.refundCp)})
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setPendingSellInstance(null)}
                    className="rounded-lg border border-amber-500/35 px-3 py-1.5 text-xs text-amber-100 hover:bg-black/35"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* ABA 3: LOJA */}
        {tab === "shop" && (
          <section className="mt-3 space-y-3" aria-label="Loja de bardas do companheiro">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-black/30 p-3 text-xs">
              <div>
                <span className="block text-[10px] uppercase text-amber-300/80">
                  Saldo do dono (paga as compras)
                </span>
                <span className="text-sm font-bold text-[#ffd27d]">
                  {formatCp(ownerCopper)}
                </span>
              </div>
              <div className="text-right text-[11px] text-amber-100/80">
                <span className="block font-semibold text-amber-200">
                  {activeView.speciesLabelPt} · {SIZE_LABEL_PT[activeView.size]} · Não humanoide
                </span>
                <span>Bardas mágicas e pescoço ficam para fatia posterior.</span>
              </div>
            </div>

            {/* Filtros */}
            <div className="flex flex-wrap gap-2 text-xs">
              <label className="flex items-center gap-1.5">
                <span className="text-amber-300/85">Categoria:</span>
                <select
                  aria-label="Filtrar por categoria de barda"
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value as CategoryFilter);
                    setPendingBuyQuote(null);
                  }}
                  className="rounded-lg border border-amber-500/35 bg-[#120d0a] px-2 py-1 text-xs text-amber-100"
                >
                  <option value="all">Todas</option>
                  <option value="light">Leve</option>
                  <option value="medium">Média</option>
                  <option value="heavy">Pesada</option>
                </select>
              </label>

              <label className="flex items-center gap-1.5">
                <span className="text-amber-300/85">Material/ACP:</span>
                <select
                  aria-label="Filtrar por material ou penalidade"
                  value={qualityFilter}
                  onChange={(e) => {
                    setQualityFilter(e.target.value as QualityFilter);
                    setPendingBuyQuote(null);
                  }}
                  className="rounded-lg border border-amber-500/35 bg-[#120d0a] px-2 py-1 text-xs text-amber-100"
                >
                  <option value="all">Todas</option>
                  <option value="zero-acp">Sem penalidade (ACP 0)</option>
                  <option value="masterwork">Obra-prima</option>
                  <option value="mithral">Mithral</option>
                  <option value="dragonhide">Couro de dragão</option>
                </select>
              </label>
            </div>

            {/* Lista + Preview verde/vermelho */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {filteredCatalog.map((item) => {
                  const selected = selectedShopItem?.id === item.id;
                  const affordable = ownerCopper >= item.priceCp;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedShopId(item.id);
                        setPendingBuyQuote(null);
                      }}
                      className={`w-full rounded-xl border p-2.5 text-left text-xs transition ${
                        selected
                          ? "border-amber-400 bg-amber-950/60"
                          : "border-amber-500/20 bg-black/25 hover:border-amber-500/45"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-[#fff1db]">{item.namePt}</span>
                        <span
                          className={`shrink-0 font-mono text-[11px] font-semibold ${
                            affordable ? "text-[#ffd27d]" : "text-red-300"
                          }`}
                        >
                          {formatCp(item.priceCp)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-amber-100/75">
                        +{item.armorBonus} CA · DES {item.maxDex === null ? "—" : `+${item.maxDex}`}{" "}
                        · ACP {item.checkPenalty} · {CATEGORY_LABEL_PT[item.effectiveCategory]} ·{" "}
                        {item.weightLb} lb.
                      </p>
                    </button>
                  );
                })}
                {filteredCatalog.length === 0 && (
                  <p className="rounded-lg border border-amber-500/20 p-3 text-xs text-amber-100/70">
                    Nenhuma barda encontrada para este filtro.
                  </p>
                )}
              </div>

              {/* Painel de preview antes/depois */}
              {selectedShopItem && shopComparison && (
                <div
                  aria-label="Previsão de impacto da barda"
                  className="space-y-2.5 rounded-xl border border-amber-500/30 bg-[#140f0b] p-3 text-xs"
                >
                  <div>
                    <h3 className="font-bold text-[#fff1db]">{selectedShopItem.namePt}</h3>
                    <p className="text-[11px] text-amber-200/80">
                      Preço: <strong>{formatCp(selectedShopItem.priceCp)}</strong> · Saldo dono:{" "}
                      <span>{formatCp(ownerCopper)}</span> →{" "}
                      <strong
                        className={
                          ownerCopper >= selectedShopItem.priceCp
                            ? "text-emerald-300"
                            : "text-red-300"
                        }
                      >
                        {formatCp(ownerCopper - selectedShopItem.priceCp)}
                      </strong>
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    {shopComparison.metrics.map((m) => (
                      <div key={m.id} className="rounded bg-black/35 px-2 py-1">
                        <span className="block text-[10px] text-amber-200/70">{m.labelPt}</span>
                        <span className={`font-semibold ${sentimentClass(m.sentiment)}`}>
                          {m.formattedFromPt} → {m.formattedToPt}
                        </span>
                      </div>
                    ))}
                  </div>

                  {selectedShopItem.notesPt.length > 0 && (
                    <ul className="space-y-0.5 text-[10px] text-amber-100/75">
                      {selectedShopItem.notesPt.map((n, i) => (
                        <li key={i}>• {n}</li>
                      ))}
                    </ul>
                  )}

                  {!pendingBuyQuote || pendingBuyQuote.entry.id !== selectedShopItem.id ? (
                    <button
                      type="button"
                      disabled={!canMutate || busy || ownerCopper < selectedShopItem.priceCp}
                      onClick={() => void handleRequestBuyQuote(selectedShopItem)}
                      className="w-full rounded-lg bg-amber-600 px-3 py-2 text-xs font-bold text-black hover:bg-amber-500 disabled:opacity-40"
                    >
                      {ownerCopper < selectedShopItem.priceCp
                        ? "Saldo insuficiente do dono"
                        : `Comprar para ${activeView.name} (${formatCp(selectedShopItem.priceCp)})`}
                    </button>
                  ) : (
                    <div
                      role="region"
                      aria-label="Confirmação de compra"
                      className="space-y-2 rounded-lg border border-emerald-500/45 bg-emerald-950/35 p-2.5"
                    >
                      <p className="text-[11px] text-emerald-100">
                        Cotação confirmada no servidor:{" "}
                        <strong>{formatCp(pendingBuyQuote.quote.priceCp ?? selectedShopItem.priceCp)}</strong>
                        . Saldo final do dono:{" "}
                        <strong>{formatCp(pendingBuyQuote.quote.ownerCopperAfter)}</strong>. O item
                        entra na mochila do companheiro (não equipa automaticamente).
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleConfirmBuy()}
                          className="flex-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40"
                        >
                          Confirmar compra
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setPendingBuyQuote(null)}
                          className="rounded-lg border border-amber-500/35 px-2.5 py-1.5 text-xs text-amber-100"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
