"use client";
import {RETURNING_ID,THROWING_ID,returningForgeEligible} from "@/lib/data/compendium/throwing-property";

import {BRILLIANT_ENERGY_PROPERTY_ID,brilliantEnergyForgeEligible} from "@/lib/data/compendium/weapon-v10-eligibility";
import { BANE_DESIGNATIONS, BANE_PROPERTY_ID } from "@/lib/data/compendium/bane-designation";
import { useEffect, useMemo, useState } from "react";
import { ForgeBaseCombobox } from "./ForgeBaseCombobox";
import { useCompendium } from "@/components/compendium/CompendiumContext";
import { fetchCompendiumSearch } from "@/lib/client/compendium";
import {
  fetchComposeOptions,
  fetchComposePreview,
  runCharacterShopCommand,
  type ComposeCatalogOptions,
  type ShopCommandInput,
  type ShopTransactionResponse,
} from "@/lib/client/shop";
import type {
  ComposedProtectionResult,
  ComposedScrollResult,
  ComposedWeaponResult,
} from "@/lib/data/compendium/compose";
import {
  SUPPORT_BADGE_STYLE,
  formatPriceCpPt,
} from "@/lib/data/compendium/display";
import { SUPPORT_LEVEL_PT } from "@/lib/data/compendium/glossary";
import type { CompendiumSortOption } from "@/lib/data/compendium/query";
import type {
  CompendiumIndexEntry,
  CompendiumKind,
  InventoryItemInstance,
  SpecialMaterialId,
} from "@/lib/data/compendium/schema";
import { getClass, resolveBuildItem } from "@/lib/data/srd";
import { formatCp } from "@/lib/game/shop";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
  DRAGONSHAPE_COLORS,
  buildArmorOfDragonshapeIndexEntry,
} from "@/lib/rules/armor-dragonshape";
import {
  druidMetalEquipmentError,
  findWildingClaspBindingByClasp,
  getWildShapeCatalogSupportOverride,
  WILD_PROPERTY_ID,
  WILDING_CLASP_INDEX_ENTRY,
  WILDING_CLASP_ITEM_ID,
} from "@/lib/rules/wild-shape-equipment";

type ShopTabId =
  | "weapons"
  | "armors"
  | "shields"
  | "forge"
  | "potions"
  | "scrolls"
  | "rings"
  | "wands"
  | "staves-rods"
  | "wondrous"
  | "goods"
  | "artifacts";

const SHOP_TABS: {
  id: ShopTabId;
  label: string;
  kinds?: CompendiumKind[];
  categories?: string[];
}[] = [
  { id: "weapons", label: "Armas", kinds: ["weapon"] },
  { id: "armors", label: "Armaduras", kinds: ["armor"] },
  { id: "shields", label: "Escudos", kinds: ["shield"] },
  { id: "forge", label: "Forja & Materiais" },
  { id: "potions", label: "Poções & Óleos", kinds: ["potion"] },
  { id: "scrolls", label: "Pergaminhos", kinds: ["spell"] },
  { id: "rings", label: "Anéis", kinds: ["magic-item"], categories: ["ring"] },
  { id: "wands", label: "Varinhas", kinds: ["magic-item"], categories: ["wand"] },
  { id: "staves-rods", label: "Cajados & Bastões", kinds: ["magic-item"], categories: ["staff", "rod"] },
  {
    id: "wondrous",
    label: "Maravilhosos",
    kinds: ["magic-item"],
    categories: ["wondrous", "specific-weapon", "specific-armor", "specific-shield"],
  },
  { id: "goods", label: "Bens & Aventura", kinds: ["goods"] },
  {
    id: "artifacts",
    label: "Artefatos",
    kinds: ["magic-item"],
    categories: ["minor-artifact", "major-artifact", "cursed"],
  },
];

const DRAGONSHAPE_SHOP_INDEX_ENTRIES = DRAGONSHAPE_COLORS.map((color) =>
  buildArmorOfDragonshapeIndexEntry(color, {
    support: ARMOR_DRAGONSHAPE_INTEGRATED_SUPPORT,
  }),
);

const PAGE_SIZE = 16;

function isCompatibleWithClass(item: CompendiumIndexEntry, classId: string): boolean {
  const cls = getClass(classId);
  if (item.kind === "weapon") {
    if (item.category === "exotic") return false;
    if (item.category === "martial" && cls.weaponProficiency !== "martial") return false;
  }
  if (item.kind === "armor") {
    if (cls.armorProficiency === "none") return false;
    if (cls.armorProficiency === "light" && item.category !== "light") return false;
    if (cls.armorProficiency === "medium" && item.category === "heavy") return false;
  }
  if (item.kind === "shield" && !cls.shield) return false;
  return true;
}

export function UniversalShopPanel({
  build,
  editable,
  onChanged,
  onEquipItem,
  performShop = runCharacterShopCommand,
}: {
  build: CharacterBuild;
  editable: boolean;
  onChanged?: (next: CharacterBuild) => void;
  onEquipItem?: (itemId: string) => void;
  performShop?: (id: string, command: ShopCommandInput) => Promise<ShopTransactionResponse>;
}) {
  const { openEntry } = useCompendium();
  const [tab, setTab] = useState<ShopTabId>("wondrous");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [maxPriceGp, setMaxPriceGp] = useState("");
  const [compatibleOnly, setCompatibleOnly] = useState(false);
  const [sort, setSort] = useState<CompendiumSortOption>("price-asc");
  const [page, setPage] = useState(1);
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  // Catalog search state
  const [catalogState, setCatalogState] = useState<{
    key: string;
    items: CompendiumIndexEntry[];
    total: number;
    error: string | null;
  }>({ key: "", items: [], total: 0, error: null });

  // Forge composer state
  const [composeOptions, setComposeOptions] = useState<ComposeCatalogOptions | null>(null);
  const [forgeCategory, setForgeCategory] = useState<"weapon" | "armor" | "shield">("weapon");
  const [forgeBaseId, setForgeBaseId] = useState("longsword");
  const [forgeMasterwork, setForgeMasterwork] = useState(true);
  const [forgeMaterialId, setForgeMaterialId] = useState<SpecialMaterialId | "">("");
  const [forgeEnhancement, setForgeEnhancement] = useState(1);
  const [forgeAbilityIds, setForgeAbilityIds] = useState<string[]>([]);
  const [forgeBaneKey,setForgeBaneKey]=useState("");
  const forgeBaneDesignation=forgeAbilityIds.includes(BANE_PROPERTY_ID)?BANE_DESIGNATIONS.find(d=>d.key===forgeBaneKey)?.designation:undefined;
  const [forgePreview, setForgePreview] = useState<{
    key: string;
    result: ComposedWeaponResult | ComposedProtectionResult | null;
    error: string | null;
  }>({ key: "", result: null, error: null });

  // Scroll composer state
  const [scrollTradition, setScrollTradition] = useState<"arcane" | "divine">("arcane");
  const [selectedScrollSpell, setSelectedScrollSpell] = useState<CompendiumIndexEntry | null>(null);
  const [scrollPreview, setScrollPreview] = useState<{
    key: string;
    result: ComposedScrollResult | null;
    error: string | null;
  }>({ key: "", result: null, error: null });

  const goldCp = build.goldCp ?? 0;

  // Debounce search text
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1);
    }, 160);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Fetch catalog page for non-forge tabs
  const activeTabDef = SHOP_TABS.find((t) => t.id === tab)!;
  const maxPriceCp = useMemo(() => {
    const parsed = Number(maxPriceGp);
    return maxPriceGp.trim() !== "" && Number.isFinite(parsed) && parsed >= 0
      ? Math.round(parsed * 100)
      : undefined;
  }, [maxPriceGp]);

  const filterKey = useMemo(
    () =>
      tab === "forge"
        ? "forge"
        : JSON.stringify({
            tab,
            q: debouncedQuery.trim(),
            maxPriceCp,
            sort,
            page,
          }),
    [tab, debouncedQuery, maxPriceCp, sort, page],
  );

  useEffect(() => {
    if (tab === "forge" || catalogState.key === filterKey) return;
    const controller = new AbortController();
    fetchCompendiumSearch(
      {
        q: debouncedQuery.trim() || undefined,
        kinds: activeTabDef.kinds,
        categories: activeTabDef.categories,
        maxPriceCp: tab !== "scrolls" && tab !== "artifacts" ? maxPriceCp : undefined,
        sort: tab === "scrolls" ? "name" : sort,
        page,
        pageSize: PAGE_SIZE,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setCatalogState({ key: filterKey, items: res.items, total: res.total, error: null });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setCatalogState({
          key: filterKey,
          items: [],
          total: 0,
          error: err instanceof Error ? err.message : "Erro ao carregar catálogo.",
        });
      });
    return () => controller.abort();
  }, [tab, activeTabDef, debouncedQuery, maxPriceCp, sort, page, filterKey, catalogState.key]);

  // Load Forge options when Forge tab is visited
  useEffect(() => {
    if (tab !== "forge" || composeOptions) return;
    const controller = new AbortController();
    fetchComposeOptions(controller.signal)
      .then((opts) => {
        if (!controller.signal.aborted) setComposeOptions(opts);
      })
      .catch(() => {
        // handled silently
      });
    return () => controller.abort();
  }, [tab, composeOptions]);

  // Live Forge server-side price preview
  const forgeKey = useMemo(
    () =>
      JSON.stringify({
        baseId: forgeBaseId,
        masterwork: forgeMasterwork,
        materialId: forgeMaterialId || undefined,
        enhancement: forgeEnhancement,
        specialAbilityIds: forgeAbilityIds,
        ...(forgeBaneDesignation?{baneDesignation:forgeBaneDesignation}:{}),
      }),
    [forgeBaseId, forgeMasterwork, forgeMaterialId, forgeEnhancement, forgeAbilityIds,forgeBaneDesignation],
  );

  useEffect(() => {
    if (tab !== "forge" || !forgeBaseId || forgePreview.key === forgeKey) return;
    const controller = new AbortController();
    fetchComposePreview(
      {
        mode: "equipment",
        baseId: forgeBaseId,
        masterwork: forgeMasterwork,
        materialId: forgeMaterialId || undefined,
        enhancement: forgeEnhancement,
        specialAbilityIds: forgeAbilityIds,
        ...(forgeBaneDesignation?{baneDesignation:forgeBaneDesignation}:{}),
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setForgePreview({
          key: forgeKey,
          result: res as ComposedWeaponResult | ComposedProtectionResult,
          error: null,
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setForgePreview({
          key: forgeKey,
          result: null,
          error: err instanceof Error ? err.message : "Composição inválida.",
        });
      });
    return () => controller.abort();
  }, [
    tab,
    forgeBaseId,
    forgeMasterwork,
    forgeMaterialId,
    forgeEnhancement,
    forgeAbilityIds,
    forgeBaneDesignation,
    forgeKey,
    forgePreview.key,
  ]);

  // Live Scroll server-side price preview
  const scrollKey = selectedScrollSpell
    ? `${selectedScrollSpell.id}::${scrollTradition}`
    : "";

  useEffect(() => {
    if (tab !== "scrolls" || !selectedScrollSpell || scrollPreview.key === scrollKey) return;
    const controller = new AbortController();
    fetchComposePreview(
      {
        mode: "scroll",
        spellId: selectedScrollSpell.id,
        tradition: scrollTradition,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setScrollPreview({ key: scrollKey, result: res as ComposedScrollResult, error: null });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setScrollPreview({
          key: scrollKey,
          result: null,
          error: err instanceof Error ? err.message : "Pergaminho indisponível nesta tradição.",
        });
      });
    return () => controller.abort();
  }, [tab, selectedScrollSpell, scrollTradition, scrollKey, scrollPreview.key]);

  async function executeShop(command: ShopCommandInput, successText: string) {
    if (!editable || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await performShop(build.id, {
        ...command,
        expectedRevision: build.shopRevision ?? 0,
      });
      onChanged?.(res.character);
      setFeedback({
        kind: "ok",
        text: res.ledgerEntry ? `${successText}: ${res.ledgerEntry.labelPt}` : successText,
      });
    } catch (err) {
      setFeedback({
        kind: "error",
        text: err instanceof Error ? err.message : "Falha ao processar operação.",
      });
    } finally {
      setBusy(false);
    }
  }

  const visibleItems = useMemo(() => {
    const baseItems: CompendiumIndexEntry[] = catalogState.items.map((item) => {
      const override = getWildShapeCatalogSupportOverride(item.id);
      return override ? { ...item, support: override.support } : item;
    });
    if (tab === "wondrous" || tab === "armors") {
      const qNorm = debouncedQuery
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      if (tab === "wondrous") {
        const claspMatchesQuery =
          !qNorm ||
          "wilding clasp fecho selvagem wilding-clasp forma selvagem druida mic".includes(qNorm) ||
          qNorm.split(/\s+/).every((tok) =>
            "wilding clasp fecho selvagem wilding-clasp forma selvagem druida mic".includes(tok),
          );
        const claspUnderMax =
          maxPriceCp === undefined || (WILDING_CLASP_INDEX_ENTRY.priceCp ?? 0) <= maxPriceCp;
        if (
          claspMatchesQuery &&
          claspUnderMax &&
          !baseItems.some((item) => item.id === WILDING_CLASP_ITEM_ID)
        ) {
          if (qNorm) {
            baseItems.unshift(WILDING_CLASP_INDEX_ENTRY);
          } else if (page === 1) {
            baseItems.push(WILDING_CLASP_INDEX_ENTRY);
          }
        }
      }
      for (const dragonEntry of DRAGONSHAPE_SHOP_INDEX_ENTRIES) {
        const haystack = [
          dragonEntry.id,
          dragonEntry.namePt,
          dragonEntry.nameEn,
          ...dragonEntry.aliases,
          ...dragonEntry.tags,
        ]
          .join(" ")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");
        const matchesQuery =
          !qNorm ||
          haystack.includes(qNorm) ||
          qNorm.split(/\s+/).every((tok) => haystack.includes(tok));
        const underMax =
          maxPriceCp === undefined || (dragonEntry.priceCp ?? 0) <= maxPriceCp;
        if (
          matchesQuery &&
          underMax &&
          !baseItems.some((item) => item.id === dragonEntry.id)
        ) {
          if (qNorm) {
            baseItems.unshift(dragonEntry);
          } else if (page === 1) {
            baseItems.push(dragonEntry);
          }
        }
      }
    }
    if (!compatibleOnly) return baseItems;
    return baseItems.filter((item) => isCompatibleWithClass(item, build.classId));
  }, [catalogState.items, compatibleOnly, build.classId, tab, debouncedQuery, maxPriceCp, page]);

  const forgeDruidMetalWarning = useMemo(() => {
    if (forgeCategory !== "armor" && forgeCategory !== "shield") return null;
    const syntheticId = forgeMaterialId
      ? `${forgeBaseId}--mat-${forgeMaterialId}`
      : forgeBaseId;
    return druidMetalEquipmentError(build, syntheticId);
  }, [build, forgeCategory, forgeBaseId, forgeMaterialId]);

  const loadingCatalog = tab !== "forge" && catalogState.key !== filterKey;
  const totalPages = Math.max(1, Math.ceil(catalogState.total / PAGE_SIZE));

  // Owned unequipped inventory instances for Sell / Consume / Equip
  const unequippedInstances = useMemo<InventoryItemInstance[]>(() => {
    if (build.inventoryInstances) {
      return build.inventoryInstances.filter((inst) => !inst.boundSlot);
    }
    return (build.bag ?? []).map((itemId, index) => ({
      instanceId: `legacy:bag-${index}:${itemId}`,
      itemId,
      quantity: 1,
      identified: true,
      origin: "legacy-migration",
      rulesVersion: build.rulesVersion ?? "3.5-srd-v1",
    }));
  }, [build.inventoryInstances, build.bag, build.rulesVersion]);

  const forgeBaseList = useMemo(() => {
    if (!composeOptions) return [];
    if (forgeCategory === "weapon") return composeOptions.weapons;
    if (forgeCategory === "armor") return composeOptions.armors;
    return composeOptions.shields;
  }, [composeOptions, forgeCategory]);

  const forgeApplicableAbilities = useMemo(() => {
    if (!composeOptions) return [];
    const targetTag =
      forgeCategory === "armor"
        ? "armor"
        : forgeCategory === "shield"
          ? "shield"
          : composeOptions.weapons.find((w) => w.id === forgeBaseId)?.attackKind === "ranged"
            ? "ranged-weapon"
            : "melee-weapon";
    return composeOptions.abilities.filter((ab) => (ab.id===RETURNING_ID ? (forgeCategory==="weapon"&&returningForgeEligible(forgeBaseId,targetTag==="ranged-weapon"?"ranged":"melee",forgeAbilityIds)) : ab.appliesTo.includes(targetTag)) && (ab.id!==THROWING_ID||!["unarmed-strike","gauntlet"].includes(forgeBaseId)) && (ab.id !== BRILLIANT_ENERGY_PROPERTY_ID || brilliantEnergyForgeEligible(forgeBaseId,targetTag==="ranged-weapon"?"ranged":"melee")) && (ab.id !== "ability-weap-disruption" || (targetTag === "melee-weapon" && (composeOptions.weapons.find(w => w.id === forgeBaseId)?.damageTypes?.includes("bludgeoning") ?? false))));
  }, [composeOptions, forgeCategory, forgeBaseId,forgeAbilityIds]);

  return (
    <div className="grid gap-4 text-[#f3e6d0]">
      {/* Balance & Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3.5 py-3">
        <div>
          <div className="text-xs text-[#9b866e]">Saldo disponível</div>
          <div className="text-lg font-semibold text-[#f0c36a]" data-testid="shop-gold-balance">
            {formatCp(goldCp)}
          </div>
        </div>
        <div className="text-right text-[11px] text-[#9b866e]">
          <div>Loja Universal SRD 3.5 · Preços validados no servidor</div>
          <div>Revenda padrão: 50% (100% para mercadorias de troca)</div>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-3 py-2 text-xs ${
            feedback.kind === "ok"
              ? "border-emerald-700/70 bg-emerald-950/40 text-emerald-200"
              : "border-red-800/70 bg-red-950/40 text-red-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Shop Domain Tabs */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Categorias da Loja">
        {SHOP_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              setTab(t.id);
              setPage(1);
              setFeedback(null);
            }}
            className={`rounded-full border px-3 py-1 text-xs transition-colors ${
              tab === t.id
                ? "border-[#c45c26] bg-[#c45c26] text-white"
                : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* FORGE COMPOSER TAB */}
      {tab === "forge" ? (
        <section className="grid gap-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#d4a054]">
              Forja Determinística SRD 3.5 (Materiais, Obra-Prima & Aprimoramentos)
            </h3>
            <div className="flex gap-1.5">
              {(
                [
                  ["weapon", "Arma"],
                  ["armor", "Armadura"],
                  ["shield", "Escudo"],
                ] as const
              ).map(([cat, label]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setForgeCategory(cat);
                    setForgeAbilityIds([]);
              setForgeBaneKey("");
                    setForgeMaterialId("");
                    if (cat === "weapon") setForgeBaseId("longsword");
                    else if (cat === "armor") setForgeBaseId("chain-shirt");
                    else setForgeBaseId("heavy-steel");
                  }}
                  className={`rounded-full border px-2.5 py-0.5 text-xs ${
                    forgeCategory === cat
                      ? "border-[#d4a054] bg-[#362414] text-[#f5cf82]"
                      : "border-[#3a2a1c] text-[#b9a48a]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid items-start gap-2.5 sm:grid-cols-2">
            <ForgeBaseCombobox key={forgeCategory} options={forgeBaseList} value={forgeBaseId} onChange={id => {
              if (id === forgeBaseId) return;
              setForgeBaseId(id);
              setForgeAbilityIds([]);
                    setForgeBaneKey("");
            }}/>

            <label className="grid gap-1 text-xs text-[#b9a48a]">
              Material Especial
              <select
                value={forgeMaterialId}
                onChange={(e) => setForgeMaterialId(e.target.value as SpecialMaterialId | "")}
                className="rounded-lg border border-[#3a2a1c] bg-[#18110c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
              >
                <option value="">Padrão (aço/couro/madeira)</option>
                {(composeOptions?.materials ?? [])
                  .filter((m) => m.appliesTo.includes(forgeCategory))
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.namePt}
                    </option>
                  ))}
              </select>
            </label>

            <label className="grid gap-1 text-xs text-[#b9a48a]">
              Aprimoramento Mágico (+0 a +5)
              <select
                value={forgeEnhancement}
                onChange={(e) => setForgeEnhancement(Number(e.target.value))}
                className="rounded-lg border border-[#3a2a1c] bg-[#18110c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
              >
                {[0, 1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? "Sem aprimoramento mágico" : `+${n}`}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2 self-end pb-1.5 text-xs text-[#b9a48a]">
              <input
                type="checkbox"
                checked={forgeMasterwork || forgeEnhancement > 0}
                disabled={forgeEnhancement > 0}
                onChange={(e) => setForgeMasterwork(e.target.checked)}
              />
              Qualidade Obra-Prima {forgeEnhancement > 0 ? "(obrigatória para mágico)" : ""}
            </label>
          </div>

          {forgeEnhancement > 0 && forgeApplicableAbilities.length > 0 && (
            <div className="grid gap-1.5">
              <div className="text-xs text-[#b9a48a]">
                Habilidades Especiais (até +10 equivalente total):
              </div>
              <div className="flex max-h-32 flex-wrap gap-1.5 overflow-auto rounded-lg border border-[#2a1f16] bg-[#18110c] p-2">
                {forgeApplicableAbilities.map((ab) => {
                  const selected = forgeAbilityIds.includes(ab.id);
                  const costTag =
                    ab.pricing.kind === "bonus-equivalent"
                      ? `+${ab.pricing.bonusEquivalent}`
                      : `+${formatPriceCpPt(ab.pricing.amountCp)}`;
                  const isWildAb = ab.id === WILD_PROPERTY_ID;
                  return (
                    <button
                      key={ab.id}
                      type="button"
                      title={
                        isWildAb
                          ? "Integração parcial na Forma Selvagem (SRD 3.5): preserva apenas CA de armadura/escudo e aprimoramento (sem ACP nem limite de DES)."
                          : undefined
                      }
                      onClick={() =>
                        setForgeAbilityIds((cur) =>
                          selected ? cur.filter((id) => id !== ab.id && !(ab.id===THROWING_ID&&id===RETURNING_ID&&!returningForgeEligible(forgeBaseId,"melee",[]))) : [...cur, ab.id],
                        )
                      }
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                        selected
                          ? "border-[#c45c26] bg-[#2a1c14] text-[#f5cf82]"
                          : "border-[#3a2a1c] text-[#b9a48a] hover:border-[#d4a054]"
                      }`}
                    >
                      {ab.namePt} ({costTag}){isWildAb ? " · Parcial" : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {forgeAbilityIds.includes(BANE_PROPERTY_ID)&&<label className="grid gap-1 text-xs text-[#b9a48a]">
            Inimigo Predileto — tipo ou subtipo
            <select aria-label="Inimigo Predileto — alvo" value={forgeBaneKey} onChange={e=>setForgeBaneKey(e.target.value)} className="rounded-lg border border-[#3a2a1c] bg-[#18110c] px-2.5 py-1.5 text-[#f3e6d0]">
              <option value="">Escolha um alvo</option>
              {BANE_DESIGNATIONS.map(d=><option key={d.key} value={d.key}>{d.labelPt}</option>)}
            </select>
            <span>Contra o alvo escolhido: aprimoramento efetivo +2 e dano adicional 2d6. A designação pertence à arma, não ao personagem.</span>
          </label>}
          {forgePreview.key !== forgeKey && <p role="status" className="text-xs text-[#b9a48a]">Calculando preço da composição…</p>}

          {forgePreview.key === forgeKey && forgePreview.error && (
            <p className="text-xs text-red-300">{forgePreview.error}</p>
          )}

          {forgePreview.key === forgeKey && forgePreview.result && (
            <div className="rounded-xl border border-[#a67c37]/60 bg-[#241911] p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-sm text-[#f0c36a]">{forgePreview.result.namePt}</strong>
                <strong className="text-sm text-[#f3e6d0]">
                  {formatPriceCpPt(forgePreview.result.totalPriceCp)}
                </strong>
              </div>
              <div className="mt-2 space-y-1 text-[#e8d6ba]" data-testid="forge-enhancement-vs-price">
                <p>Aprimoramento real: +{forgePreview.result.enhancement} {forgeCategory === "weapon" ? "no ataque e dano" : "na CA"}</p>
                <p>Bônus equivalente para preço: +{forgePreview.result.equivalentBonus} (não é um bônus adicional de combate)</p>
              </div>
              <ul className="mt-2 space-y-1 text-[#b9a48a]">
                {forgePreview.result.priceBreakdown.map((line, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span>{line.labelPt}</span>
                    <span>{formatPriceCpPt(line.amountCp)}</span>
                  </li>
                ))}
              </ul>
              {forgeAbilityIds.includes(WILD_PROPERTY_ID) && (
                <p
                  data-testid="forge-wild-support-note"
                  className="mt-2 rounded-lg border border-emerald-500/40 bg-emerald-950/35 px-2.5 py-1.5 text-[11px] text-emerald-200"
                >
                  Propriedade Wild (+3 equiv., SRD 3.5) automatizada na Forma Selvagem: preserva
                  apenas o bônus de armadura/escudo e aprimoramento (sem penalidade de armadura nem
                  limite de DES).
                </p>
              )}
              {forgePreview.result.notesPt.filter(note=>note.startsWith("Bane:")||note.startsWith("Velocidade à distância:")).map(note=><p key={note} className="mt-2 rounded-lg border border-amber-500/40 bg-amber-950/30 px-2.5 py-1.5 text-xs text-amber-200">{note}</p>)}
              {forgeDruidMetalWarning && (
                <p
                  data-testid="forge-druid-metal-warning"
                  className="mt-2 rounded-lg border border-amber-500/50 bg-amber-950/40 px-2.5 py-1.5 text-[11px] text-amber-200"
                >
                  ⚠ {forgeDruidMetalWarning}
                </p>
              )}
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  disabled={!editable || busy || forgePreview.result.totalPriceCp > goldCp}
                  onClick={() =>
                    void executeShop(
                      {
                        action: "compose-buy",
                        baseId: forgeBaseId,
                        masterwork: forgeMasterwork || forgeEnhancement > 0,
                        materialId: forgeMaterialId || undefined,
                        enhancement: forgeEnhancement,
                        specialAbilityIds: forgeAbilityIds,
                        ...(forgeBaneDesignation?{baneDesignation:forgeBaneDesignation}:{}),
                      },
                      "Encomenda forjada",
                    )
                  }
                  className="rounded-full bg-[#c45c26] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-40"
                >
                  {forgePreview.result.totalPriceCp > goldCp
                    ? "Ouro insuficiente"
                    : `Comprar por ${formatPriceCpPt(forgePreview.result.totalPriceCp)}`}
                </button>
              </div>
            </div>
          )}
        </section>
      ) : (
        /* STANDARD CATALOG & SCROLLS SEARCH */
        <section className="grid gap-3">
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <input
              type="search"
              aria-label="Buscar na Loja Universal"
              placeholder={
                tab === "scrolls"
                  ? "Buscar magias do compêndio para pergaminho (PT ou EN)..."
                  : "Buscar item na loja (PT ou EN)..."
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-xs text-[#f3e6d0] placeholder:text-[#7a6855]"
            />

            {tab === "scrolls" ? (
              <select
                aria-label="Tradição do pergaminho"
                value={scrollTradition}
                onChange={(e) => setScrollTradition(e.target.value as "arcane" | "divine")}
                className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
              >
                <option value="arcane">Pergaminho Arcano</option>
                <option value="divine">Pergaminho Divino</option>
              </select>
            ) : (
              <input
                type="number"
                min={0}
                aria-label="Preço máximo em PO"
                placeholder="Máx. PO"
                value={maxPriceGp}
                onChange={(e) => {
                  setMaxPriceGp(e.target.value);
                  setPage(1);
                }}
                className="w-28 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
              />
            )}

            {tab !== "scrolls" && (
              <select
                aria-label="Ordenar loja"
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value as CompendiumSortOption);
                  setPage(1);
                }}
                className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
              >
                <option value="price-asc">Menor preço</option>
                <option value="price-desc">Maior preço</option>
                <option value="name">Nome A–Z</option>
                <option value="relevance">Relevância</option>
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9b866e]">
            <div className="flex flex-wrap items-center gap-3">
              {(tab === "weapons" || tab === "armors" || tab === "shields") && (
                <label className="flex items-center gap-1.5 text-[#b9a48a]">
                  <input
                    type="checkbox"
                    checked={compatibleOnly}
                    onChange={(e) => setCompatibleOnly(e.target.checked)}
                  />
                  Compatíveis com minha proficiência
                </label>
              )}
              {(tab === "potions" || tab === "goods") && (
                <label className="flex items-center gap-1.5 text-[#b9a48a]">
                  Qtd.:
                  <select
                    aria-label="Quantidade de compra"
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-0.5 text-xs text-[#f3e6d0]"
                  >
                    {[1, 2, 3, 5, 10].map((q) => (
                      <option key={q} value={q}>
                        ×{q}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <span>
              {loadingCatalog
                ? "Carregando..."
                : `${catalogState.total.toLocaleString("pt-BR")} itens · pág. ${page}/${totalPages}`}
            </span>
          </div>

          {/* Scroll preview card when a spell is selected */}
          {tab === "scrolls" && selectedScrollSpell && (
            <div className="rounded-xl border border-[#a67c37]/60 bg-[#241911] p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-[#f0c36a]">
                  {scrollPreview.result?.namePt ?? selectedScrollSpell.namePt}
                </strong>
                {scrollPreview.result && (
                  <strong className="text-[#f3e6d0]">
                    {formatPriceCpPt(scrollPreview.result.totalPriceCp)}
                  </strong>
                )}
              </div>
              {scrollPreview.error && (
                <p className="mt-1 text-red-300">{scrollPreview.error}</p>
              )}
              {scrollPreview.result && (
                <>
                  <ul className="mt-1.5 space-y-0.5 text-[#b9a48a]">
                    {scrollPreview.result.priceBreakdown.map((line, i) => (
                      <li key={i} className="flex justify-between gap-2">
                        <span>{line.labelPt}</span>
                        <span>{formatPriceCpPt(line.amountCp)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2.5 flex justify-end">
                    <button
                      type="button"
                      disabled={!editable || busy || scrollPreview.result.totalPriceCp > goldCp}
                      onClick={() =>
                        void executeShop(
                          {
                            action: "scroll-buy",
                            spellId: selectedScrollSpell.id,
                            tradition: scrollTradition,
                          },
                          "Pergaminho adquirido",
                        )
                      }
                      className="rounded-full bg-[#c45c26] px-4 py-1 text-xs text-white disabled:opacity-40"
                    >
                      {scrollPreview.result.totalPriceCp > goldCp
                        ? "Ouro insuficiente"
                        : "Comprar pergaminho"}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {catalogState.error && (
            <p className="text-xs text-red-300">{catalogState.error}</p>
          )}

          <div className="grid max-h-[24rem] gap-2 overflow-auto pr-1 sm:grid-cols-2">
            {visibleItems.map((item) => {
              const qty = tab === "potions" || tab === "goods" ? quantity : 1;
              const totalPriceCp = item.priceCp !== null ? item.priceCp * qty : null;
              const canAfford = totalPriceCp !== null && totalPriceCp <= goldCp;
              const compatible = isCompatibleWithClass(item, build.classId);

              return (
                <div
                  key={`${item.kind}:${item.id}`}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium text-[#f0e2c0]">{item.namePt}</span>
                      <button
                        type="button"
                        aria-label={`Consultar ${item.namePt} no compêndio`}
                        onClick={() => openEntry(item.id, { kind: item.kind })}
                        className="shrink-0 rounded-full border border-[#3a2a1c] px-1.5 py-0 text-[10px] text-[#d4a054] hover:border-[#d4a054]"
                      >
                        ⓘ
                      </button>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span
                        className={`rounded-full border px-2 py-0.5 ${SUPPORT_BADGE_STYLE[item.support]}`}
                      >
                        {SUPPORT_LEVEL_PT[item.support]?.label ?? item.support}
                      </span>
                      {!compatible && (
                        <span className="rounded-full border border-amber-700/60 bg-amber-950/40 px-2 py-0.5 text-amber-200">
                          Sem proficiência
                        </span>
                      )}
                    </div>

                    <p className="mt-1.5 line-clamp-2 text-xs text-[#b9a48a]">{item.summaryPt}</p>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[#251a12] pt-2">
                    {tab === "scrolls" ? (
                      <>
                        <span className="text-[11px] text-[#9b866e]">
                          Círculos:{" "}
                          {Object.values(item.spellLevels ?? {})
                            .filter((v, i, arr) => arr.indexOf(v) === i)
                            .sort((a, b) => a - b)
                            .map((c) => `${c}º`)
                            .join("/")}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedScrollSpell(item)}
                          className="rounded-full border border-[#d4a054] px-3 py-1 text-xs text-[#f0c36a] hover:bg-[#2a1d12]"
                        >
                          Calcular pergaminho
                        </button>
                      </>
                    ) : item.priced && totalPriceCp !== null ? (
                      <>
                        <span className="text-xs font-semibold text-[#d4a054]">
                          {formatPriceCpPt(totalPriceCp)}
                          {qty > 1 ? ` (×${qty})` : ""}
                        </span>
                        <button
                          type="button"
                          disabled={!editable || busy || !canAfford}
                          onClick={() =>
                            void executeShop(
                              { action: "buy", itemId: item.id, quantity: qty },
                              "Comprado",
                            )
                          }
                          className="rounded-full bg-[#c45c26] px-3 py-1 text-xs text-white disabled:opacity-40"
                        >
                          {!editable ? "Consulta" : canAfford ? "Comprar" : "Sem PO"}
                        </button>
                      </>
                    ) : (
                      <span className="text-[11px] text-amber-300/80">
                        Não comercializável · definido pelo mestre
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                disabled={page <= 1 || loadingCatalog}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-full border border-[#3a2a1c] px-3 py-1 text-[#f3e6d0] disabled:opacity-40"
              >
                ← Anterior
              </button>
              <span className="text-[#9b866e]">
                Página {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages || loadingCatalog}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-full border border-[#3a2a1c] px-3 py-1 text-[#f3e6d0] disabled:opacity-40"
              >
                Próxima →
              </button>
            </div>
          )}
        </section>
      )}

      {/* Owned Unequipped Instances (Sell / Consume / Equip) */}
      <section className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4a054]">
            Na Mochila ({unequippedInstances.length})
          </h3>
          <span className="text-[11px] text-[#9b866e]">
            Desequipe um item antes de vendê-lo
          </span>
        </div>

        {unequippedInstances.length === 0 ? (
          <p className="mt-2 text-xs text-[#9b866e]">Mochila vazia.</p>
        ) : (
          <ul className="mt-2 grid max-h-48 gap-1.5 overflow-auto pr-1">
            {unequippedInstances.map((inst) => {
              const cat = resolveBuildItem(build, inst.instanceId) ?? resolveBuildItem(build, inst.itemId);
              const label = inst.resolved?.namePt ?? cat?.name ?? inst.itemId;
              const isClasp = inst.itemId === WILDING_CLASP_ITEM_ID;
              const attachedClaspBinding = isClasp
                ? findWildingClaspBindingByClasp(build, inst.instanceId)
                : undefined;
              const isEquipable = cat ? cat.slot !== "goods" && !isClasp : false;
              const isConsumable =
                Boolean(inst.resolved?.consumable) ||
                inst.maxCharges !== undefined ||
                inst.itemId.startsWith("potion-") ||
                inst.itemId.startsWith("scroll-");

              return (
                <li
                  key={inst.instanceId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2a1f16] bg-[#18110c] px-2.5 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[#f3e6d0]">
                      {label}
                      {attachedClaspBinding && (
                        <span className="ml-1.5 rounded-full border border-amber-400/55 bg-amber-950/65 px-2 py-0.5 text-[10px] text-amber-200">
                          Preso ({attachedClaspBinding.targetSlot})
                        </span>
                      )}
                      {inst.maxCharges !== undefined && (
                        <span className="ml-1.5 rounded-full bg-[#2a1d12] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                          {inst.charges ?? inst.maxCharges}/{inst.maxCharges} cargas
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {!isClasp && (
                      <button
                        type="button"
                        aria-label={`Consultar ${label} no compêndio`}
                        onClick={() => openEntry(inst.itemId)}
                        className="rounded-full border border-[#3a2a1c] px-1.5 py-0 text-[10px] text-[#b9a48a] hover:text-[#d4a054]"
                      >
                        ⓘ
                      </button>
                    )}
                    {editable && isEquipable && onEquipItem && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onEquipItem(inst.itemId)}
                        className="text-xs text-[#d4a054] hover:underline disabled:opacity-40"
                      >
                        Equipar
                      </button>
                    )}
                    {editable && isConsumable && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void executeShop(
                            { action: "consume", instanceId: inst.instanceId },
                            "Item ativado",
                          )
                        }
                        className="text-xs text-emerald-300 hover:underline disabled:opacity-40"
                      >
                        Usar
                      </button>
                    )}
                    {editable && (
                      <button
                        type="button"
                        disabled={busy || Boolean(attachedClaspBinding)}
                        title={
                          attachedClaspBinding
                            ? "Solte o Fecho Selvagem do item equipado antes de vendê-lo."
                            : undefined
                        }
                        onClick={() =>
                          void executeShop(
                            { action: "sell", instanceId: inst.instanceId },
                            "Vendido",
                          )
                        }
                        className="text-xs text-[#c45c26] hover:underline disabled:opacity-40"
                      >
                        Vender
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Collapsible Economy Ledger */}
      {(build.economyLog?.length ?? 0) > 0 && (
        <details className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs">
          <summary className="cursor-pointer font-medium text-[#d4a054]">
            Histórico de Transações ({build.economyLog!.length})
          </summary>
          <ul className="mt-2 max-h-40 space-y-1 overflow-auto text-[11px] text-[#b9a48a]">
            {[...build.economyLog!].reverse().map((tx) => (
              <li
                key={tx.txId}
                className="flex items-center justify-between gap-2 border-b border-[#251a12] pb-1 last:border-0"
              >
                <span className="truncate">
                  <strong className="text-[#f3e6d0]">{tx.labelPt}</strong>
                  {tx.notePt ? ` · ${tx.notePt}` : ""}
                </span>
                <span className={tx.deltaCp < 0 ? "text-red-300" : tx.deltaCp > 0 ? "text-emerald-300" : "text-[#9b866e]"}>
                  {tx.deltaCp > 0 ? `+${formatCp(tx.deltaCp)}` : tx.deltaCp < 0 ? formatCp(tx.deltaCp) : "Uso"}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
