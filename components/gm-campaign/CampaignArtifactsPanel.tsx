"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  GmArtifactCategory,
  GmArtifactDefinition,
  GmArtifactEquipState,
  GmArtifactHolderKind,
  GmArtifactInstance,
  GmArtifactPower,
  GmArtifactState,
  GmArtifactVisibility,
  GmArtifactsVaultPayload,
} from "@/lib/game/gm-campaign/artifacts";
import { GmApiClientError, gmFetch } from "./client-api";

const CATEGORY_LABELS: Record<GmArtifactCategory, string> = {
  shield: "Escudo",
  weapon: "Arma",
  armor: "Armadura",
  wondrous: "Item maravilhoso",
  orb: "Orbe / Relíquia",
  staff: "Cajado",
  ring: "Anel",
  relic: "Relíquia",
};

const STATE_LABELS: Record<GmArtifactState, string> = {
  draft: "Rascunho",
  active: "Ativo",
  retired: "Aposentado",
};

const VISIBILITY_LABELS: Record<GmArtifactVisibility, string> = {
  "gm-secret": "Secreto (só Mestre)",
  "holder-only": "Apenas portador + Mestre",
  public: "Público na campanha (lore)",
};

const BASE_EQUIPMENT_PRESETS: Array<{ id: string; label: string; category: GmArtifactCategory; slot: string }> = [
  { id: "", label: "Sem equipamento base (sem slot físico)", category: "relic", slot: "slotless" },
  { id: "heavy-steel", label: "Escudo pesado de aço (+2 CA)", category: "shield", slot: "shield" },
  { id: "shield-heavy-wooden", label: "Escudo pesado de madeira (+2 CA)", category: "shield", slot: "shield" },
  { id: "shield-light-steel", label: "Escudo leve de aço (+1 CA)", category: "shield", slot: "shield" },
  { id: "longsword", label: "Espada longa (1d8)", category: "weapon", slot: "weapon" },
  { id: "greatsword", label: "Espada larga / Montante (2d6)", category: "weapon", slot: "weapon" },
  { id: "quarterstaff", label: "Bordão / Cajado (1d6)", category: "staff", slot: "weapon" },
  { id: "chain-shirt", label: "Camisão de cota de malha (+4 CA)", category: "armor", slot: "armor" },
  { id: "breastplate", label: "Peitoral de aço (+5 CA)", category: "armor", slot: "armor" },
];

type PowerPresetMode = "none" | "substitute-prepared-spell" | "narrative-revelation" | "gm-adjudicated";

interface EditorPowerDraft {
  id: string;
  kind: GmArtifactPower["kind"];
  name: string;
  descriptionPublic: string;
  notesGm: string;
  visibility: "public" | "gm-secret";
  unlimited: boolean;
  maxUses: number;
  recharge: "long-rest" | "encounter" | "manual";
  requireEquipped: boolean;
  disableWhenMelded: boolean;
  requireIdentified: boolean;
  // substitute-prepared-spell
  allowedSpellListId: "cleric" | "druid" | "wizard" | "paladin" | "ranger";
  circleRule: "same-or-lower" | "same-only";
  allowDomainSlot: boolean;
  enforceAlignmentDescriptor: boolean;
  // narrative-revelation
  revelationTheme: string;
  // gm-adjudicated
  ruleSummaryPt: string;
  rollExpr: string;
  allowPlayerTrigger: boolean;
}

function makeDefaultPowerDraft(kind: GmArtifactPower["kind"]): EditorPowerDraft {
  if (kind === "substitute-prepared-spell") {
    return {
      id: "substitute-divine-spell",
      kind: "substitute-prepared-spell",
      name: "Substituição Divina",
      descriptionPublic:
        "Durante o turno, sacrifica uma magia preparada ainda disponível para conjurar outra magia elegível da lista de clérigo do mesmo círculo ou inferior, preservando componentes, alcance, CD real e demais regras.",
      notesGm: "",
      visibility: "public",
      unlimited: false,
      maxUses: 3,
      recharge: "long-rest",
      requireEquipped: true,
      disableWhenMelded: true,
      requireIdentified: true,
      allowedSpellListId: "cleric",
      circleRule: "same-or-lower",
      allowDomainSlot: false,
      enforceAlignmentDescriptor: true,
      revelationTheme: "",
      ruleSummaryPt: "",
      rollExpr: "",
      allowPlayerTrigger: false,
    };
  }
  if (kind === "narrative-revelation") {
    return {
      id: "narrative-vision",
      kind: "narrative-revelation",
      name: "Visão Revelada",
      descriptionPublic:
        "Permite ao Mestre revelar fragmentos, pistas ou visões privadas a destinatários escolhidos.",
      notesGm: "",
      visibility: "public",
      unlimited: true,
      maxUses: 1,
      recharge: "manual",
      requireEquipped: false,
      disableWhenMelded: false,
      requireIdentified: false,
      allowedSpellListId: "cleric",
      circleRule: "same-or-lower",
      allowDomainSlot: false,
      enforceAlignmentDescriptor: true,
      revelationTheme: "visão / fragmento",
      ruleSummaryPt: "",
      rollExpr: "",
      allowPlayerTrigger: false,
    };
  }
  return {
    id: `power-${Math.random().toString(36).slice(2, 7)}`,
    kind: "gm-adjudicated",
    name: "Efeito Especial (Homebrew)",
    descriptionPublic: "Efeito especial arbitrado pelo Mestre conforme a cena.",
    notesGm: "",
    visibility: "public",
    unlimited: false,
    maxUses: 1,
    recharge: "long-rest",
    requireEquipped: true,
    disableWhenMelded: true,
    requireIdentified: true,
    allowedSpellListId: "cleric",
    circleRule: "same-or-lower",
    allowDomainSlot: false,
    enforceAlignmentDescriptor: true,
    revelationTheme: "",
    ruleSummaryPt: "Efeito especial da campanha — confirmar resultado com o Mestre.",
    rollExpr: "",
    allowPlayerTrigger: true,
  };
}

function powerToDraft(power: GmArtifactPower): EditorPowerDraft {
  const base = makeDefaultPowerDraft(power.kind);
  return {
    ...base,
    id: power.id,
    kind: power.kind,
    name: power.name,
    descriptionPublic: power.descriptionPublic,
    notesGm: power.notesGm ?? "",
    visibility: power.visibility,
    unlimited: power.useLimit.kind === "unlimited",
    maxUses: power.useLimit.kind === "per-recharge" ? power.useLimit.maxUses : 3,
    recharge: power.useLimit.kind === "per-recharge" ? power.useLimit.recharge : "long-rest",
    requireEquipped: power.conditions.requireEquipped,
    disableWhenMelded: power.conditions.disableWhenMelded,
    requireIdentified: power.conditions.requireIdentified,
    ...(power.kind === "substitute-prepared-spell"
      ? {
          allowedSpellListId: power.payload.allowedSpellListId,
          circleRule: power.payload.circleRule,
          allowDomainSlot: power.payload.allowDomainSlot,
          enforceAlignmentDescriptor: power.payload.enforceAlignmentDescriptor,
        }
      : {}),
    ...(power.kind === "narrative-revelation"
      ? { revelationTheme: power.payload.revelationTheme ?? "" }
      : {}),
    ...(power.kind === "gm-adjudicated"
      ? {
          ruleSummaryPt: power.payload.ruleSummaryPt,
          rollExpr: power.payload.rollExpr ?? "",
          allowPlayerTrigger: power.payload.allowPlayerTrigger,
        }
      : {}),
  };
}

function draftToPower(draft: EditorPowerDraft): GmArtifactPower {
  const useLimit = draft.unlimited
    ? ({ kind: "unlimited" } as const)
    : ({
        kind: "per-recharge",
        maxUses: Math.max(1, Math.min(99, Math.floor(draft.maxUses || 1))),
        recharge: draft.recharge,
      } as const);
  const common = {
    id: draft.id.trim() || `power-${Date.now()}`,
    contractVersion: 1 as const,
    name: draft.name.trim() || "Poder",
    descriptionPublic: draft.descriptionPublic.trim(),
    ...(draft.notesGm.trim() ? { notesGm: draft.notesGm } : {}),
    visibility: draft.visibility,
    useLimit,
    conditions: {
      requireEquipped: draft.requireEquipped,
      disableWhenMelded: draft.disableWhenMelded,
      requireIdentified: draft.requireIdentified,
    },
    homebrew: true,
  };
  if (draft.kind === "substitute-prepared-spell") {
    return {
      ...common,
      kind: "substitute-prepared-spell",
      mode: "executable",
      activation: "standard",
      payload: {
        allowedSpellListId: draft.allowedSpellListId,
        circleRule: draft.circleRule,
        allowDomainSlot: draft.allowDomainSlot,
        enforceAlignmentDescriptor: draft.enforceAlignmentDescriptor,
        enforceAbilityMinimum: true,
      },
    };
  }
  if (draft.kind === "narrative-revelation") {
    return {
      ...common,
      kind: "narrative-revelation",
      mode: "gm-adjudicated",
      activation: "narrative",
      payload: {
        ...(draft.revelationTheme.trim() ? { revelationTheme: draft.revelationTheme.trim() } : {}),
        allowPlayerRequest: false,
      },
    };
  }
  return {
    ...common,
    kind: "gm-adjudicated",
    mode: "gm-adjudicated",
    activation: "standard",
    payload: {
      ruleSummaryPt: draft.ruleSummaryPt.trim() || draft.descriptionPublic.trim() || "Poder homebrew.",
      ...(draft.rollExpr.trim() ? { rollExpr: draft.rollExpr.trim() } : {}),
      allowPlayerTrigger: draft.allowPlayerTrigger,
    },
  };
}

export function CampaignArtifactsPanel({
  campaignId,
  onChanged,
}: {
  campaignId: string;
  onChanged?: () => Promise<void> | void;
}) {
  const [vault, setVault] = useState<GmArtifactsVaultPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<"vault" | "create" | "revelations" | "log">("vault");

  // Definition editor state (create or edit)
  const [editingDef, setEditingDef] = useState<GmArtifactDefinition | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<GmArtifactCategory>("shield");
  const [baseItemId, setBaseItemId] = useState("heavy-steel");
  const [slot, setSlot] = useState<string>("shield");
  const [descriptionPublic, setDescriptionPublic] = useState("");
  const [notesGm, setNotesGm] = useState("");
  const [artAssetId, setArtAssetId] = useState("");
  const [uniqueInCampaign, setUniqueInCampaign] = useState(true);
  const [visibility, setVisibility] = useState<GmArtifactVisibility>("holder-only");
  const [state, setState] = useState<GmArtifactState>("draft");
  const [powers, setPowers] = useState<EditorPowerDraft[]>([]);
  const [createInitialInstance, setCreateInitialInstance] = useState(true);

  // Transfer modal/inline state
  const [transferringInstance, setTransferringInstance] = useState<GmArtifactInstance | null>(null);
  const [toHolderKind, setToHolderKind] = useState<GmArtifactHolderKind>("vault");
  const [toHolderId, setToHolderId] = useState("");
  const [transferEquipState, setTransferEquipState] = useState<GmArtifactEquipState>("equipped");
  const [transferReason, setTransferReason] = useState("");

  // Revelation draft/publish state
  const [revInstanceId, setRevInstanceId] = useState("");
  const [revTitle, setRevTitle] = useState("");
  const [revDraftText, setRevDraftText] = useState("");
  const [revAssetId, setRevAssetId] = useState("");
  const [revAudience, setRevAudience] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const data = await gmFetch<GmArtifactsVaultPayload>(`/api/mesa/${campaignId}/artifacts`);
      setVault(data);
      setError(null);
      if (!revInstanceId && data.instances.length > 0) {
        setRevInstanceId(data.instances[0]!.id);
      }
    } catch (err) {
      if (err instanceof GmApiClientError && (err.status === 404 || err.status === 503)) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : "Falha ao carregar o Cofre de Artefatos.");
      }
    } finally {
      setLoading(false);
    }
  }, [campaignId, revInstanceId]);

  useEffect(() => {
    let active = true;
    gmFetch<GmArtifactsVaultPayload>(`/api/mesa/${campaignId}/artifacts`)
      .then((data) => {
        if (!active) return;
        setVault(data);
        setError(null);
        setRevInstanceId((cur) => cur || data.instances[0]?.id || "");
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof GmApiClientError && (err.status === 404 || err.status === 503)) {
          setError(err.message);
        } else {
          setError(err instanceof Error ? err.message : "Falha ao carregar o Cofre de Artefatos.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [campaignId]);

  function resetEditor(preset: PowerPresetMode = "none") {
    setEditingDef(null);
    setNotesGm("");
    setArtAssetId("");
    setUniqueInCampaign(true);
    setVisibility("holder-only");
    setState("draft");
    setCreateInitialInstance(true);
    if (preset === "substitute-prepared-spell") {
      setName("");
      setCategory("shield");
      setBaseItemId("heavy-steel");
      setSlot("shield");
      setDescriptionPublic(
        "Escudo sagrado único da campanha. Permite ao portador converter uma magia preparada de clérigo em outra magia elegível da lista clerical.",
      );
      setPowers([makeDefaultPowerDraft("substitute-prepared-spell")]);
    } else if (preset === "narrative-revelation") {
      setName("");
      setCategory("orb");
      setBaseItemId("");
      setSlot("slotless");
      setDescriptionPublic("Relíquia singular capaz de revelar visões e fragmentos ao grupo.");
      setPowers([makeDefaultPowerDraft("narrative-revelation")]);
    } else if (preset === "gm-adjudicated") {
      setName("");
      setCategory("weapon");
      setBaseItemId("longsword");
      setSlot("weapon");
      setDescriptionPublic("Arma ou item único da campanha com propriedade homebrew.");
      setPowers([makeDefaultPowerDraft("gm-adjudicated")]);
    } else {
      setName("");
      setCategory("relic");
      setBaseItemId("");
      setSlot("slotless");
      setDescriptionPublic("");
      setPowers([]);
    }
  }

  function startEditDefinition(def: GmArtifactDefinition) {
    setEditingDef(def);
    setName(def.name);
    setCategory(def.category);
    setBaseItemId(def.equipmentBase?.baseItemId ?? "");
    setSlot(def.equipmentBase?.slot ?? "slotless");
    setDescriptionPublic(def.descriptionPublic);
    setNotesGm(def.notesGm ?? "");
    setArtAssetId(def.artAssetId ?? "");
    setUniqueInCampaign(def.uniqueInCampaign);
    setVisibility(def.visibility);
    setState(def.state);
    setPowers(def.powers.map(powerToDraft));
    setCreateInitialInstance(false);
    setSubTab("create");
    setError(null);
    setNotice(null);
  }

  async function handleSaveDefinition(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payloadPowers = powers.map(draftToPower);
      const equipmentBase =
        baseItemId || slot !== "slotless"
          ? {
              ...(baseItemId ? { baseItemId } : {}),
              slot,
              bonuses: editingDef?.equipmentBase?.bonuses ?? [],
            }
          : null;

      if (editingDef) {
        await gmFetch(`/api/mesa/${campaignId}/artifacts/${editingDef.id}`, {
          method: "PATCH",
          json: {
            name: name.trim(),
            category,
            equipmentBase,
            descriptionPublic,
            notesGm: notesGm.trim() ? notesGm : null,
            artAssetId: artAssetId || null,
            uniqueInCampaign,
            visibility,
            state,
            powers: payloadPowers,
            expectedRevision: editingDef.revision,
          },
        });
        setNotice(`Artefato "${name.trim()}" atualizado (rev. ${editingDef.revision + 1}).`);
      } else {
        await gmFetch(`/api/mesa/${campaignId}/artifacts`, {
          method: "POST",
          json: {
            name: name.trim(),
            category,
            equipmentBase,
            descriptionPublic,
            ...(notesGm.trim() ? { notesGm } : {}),
            ...(artAssetId ? { artAssetId } : {}),
            uniqueInCampaign,
            visibility,
            state,
            powers: payloadPowers,
            homebrew: true,
            ...(createInitialInstance
              ? {
                  initialInstance: {
                    holderKind: "vault",
                    identified: true,
                    provenance: "Criado no Cofre da Campanha",
                  },
                }
              : {}),
          },
        });
        setNotice(`Artefato "${name.trim()}" salvo na Caixa de Artefatos.`);
      }
      resetEditor();
      setSubTab("vault");
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar artefato.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishDefinition(def: GmArtifactDefinition) {
    setBusy(true);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/artifacts/${def.id}`, {
        method: "PATCH",
        json: { state: "active", expectedRevision: def.revision },
      });
      setNotice(`"${def.name}" publicado como ativo nesta campanha.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao publicar artefato.");
    } finally {
      setBusy(false);
    }
  }

  async function handleMintInstance(def: GmArtifactDefinition) {
    setBusy(true);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/artifacts/${def.id}/instances`, {
        method: "POST",
        json: { holderKind: "vault", identified: true, provenance: "Instanciado pelo Mestre" },
      });
      setNotice(`Instância única criada no cofre para "${def.name}".`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao criar instância.");
    } finally {
      setBusy(false);
    }
  }

  async function handleTransferSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!transferringInstance) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await gmFetch<{ instance: GmArtifactInstance; warning?: string }>(
        `/api/mesa/${campaignId}/artifacts/instances/${transferringInstance.id}/transfer`,
        {
          method: "POST",
          json: {
            toHolderKind,
            toHolderId:
              toHolderKind === "hero" || toHolderKind === "roster" || toHolderKind === "npc"
                ? toHolderId || null
                : null,
            equipState: transferEquipState,
            reason: transferReason.trim(),
            expectedRevision: transferringInstance.revision,
          },
        },
      );
      setNotice(
        res.warning
          ? `Transferência concluída com aviso: ${res.warning}`
          : "Transferência concluída preservando cargas e histórico.",
      );
      setTransferringInstance(null);
      setTransferReason("");
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na transferência.");
    } finally {
      setBusy(false);
    }
  }

  async function handleInstanceQuickAction(
    inst: GmArtifactInstance,
    patch: Record<string, unknown>,
    okMsg: string,
  ) {
    setBusy(true);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/artifacts/instances/${inst.id}`, {
        method: "PATCH",
        json: { ...patch, expectedRevision: inst.revision },
      });
      setNotice(okMsg);
      await load();
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao atualizar instância.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveRevelationDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!vault || !revInstanceId) return;
    const inst = vault.instances.find((i) => i.id === revInstanceId);
    const def = inst ? vault.definitions.find((d) => d.id === inst.definitionId) : undefined;
    const powerId =
      def?.powers.find((p) => p.kind === "narrative-revelation")?.id ??
      def?.powers[0]?.id ??
      "narrative-vision";
    setBusy(true);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/artifacts/instances/${revInstanceId}/revelations`, {
        method: "POST",
        json: {
          action: "upsert_draft",
          powerId,
          title: revTitle.trim(),
          draftText: revDraftText.trim(),
          ...(revAssetId ? { draftAssetId: revAssetId } : {}),
          audienceUserIds: revAudience,
        },
      });
      setNotice("Rascunho privado de revelação salvo (ainda oculto aos jogadores).");
      setRevTitle("");
      setRevDraftText("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao salvar rascunho de revelação.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishRevelation(revId: string, instanceId: string, audienceIds: string[], revision: number) {
    if (audienceIds.length === 0) {
      setError("Selecione ao menos um jogador destinatário antes de revelar.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/artifacts/instances/${instanceId}/revelations`, {
        method: "POST",
        json: {
          action: "publish",
          revelationId: revId,
          audienceUserIds: audienceIds,
          expectedRevision: revision,
        },
      });
      setNotice("Revelação divulgada apenas aos destinatários escolhidos.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao divulgar revelação.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeRevelation(revId: string, instanceId: string, revision: number) {
    setBusy(true);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/artifacts/instances/${instanceId}/revelations`, {
        method: "POST",
        json: {
          action: "revoke",
          revelationId: revId,
          expectedRevision: revision,
        },
      });
      setNotice("Acesso futuro à revelação revogado (histórico já emitido preservado).");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao revogar revelação.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <p className="text-xs text-[#b9a48a]">Carregando Cofre de Artefatos...</p>;
  }

  if (!vault) {
    return (
      <div className="rounded-xl border border-amber-700/50 bg-amber-950/30 p-4 text-xs text-amber-200">
        {error ?? "Cofre de Artefatos indisponível."}
      </div>
    );
  }

  const defById = new Map(vault.definitions.map((d) => [d.id, d]));
  const playerMembers = vault.members.filter((m) => m.role === "player");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-4">
        <div>
          <h2 className="text-lg font-semibold text-[#f0c36a]">Caixa de Artefatos da Campanha</h2>
          <p className="text-xs text-[#b9a48a]">
            Gerencie relíquias únicas, instâncias, transferências, cargas por descanso e revelações narrativas desta campanha.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(
            [
              ["vault", `Cofre (${vault.definitions.length})`],
              ["create", editingDef ? "Editar artefato" : "+ Novo artefato"],
              ["revelations", `Revelações (${vault.revelations.length})`],
              ["log", `Histórico (${vault.custodyLog.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id === "create" && subTab !== "create" && !editingDef) resetEditor("substitute-prepared-spell");
                setSubTab(id);
              }}
              className={`rounded-lg px-3 py-1.5 font-medium ${
                subTab === id
                  ? "bg-[#c45c26] text-white"
                  : "border border-[#3a2a1c] bg-[#16100c] text-[#b9a48a] hover:text-[#f3e6d0]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/35 px-4 py-2.5 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      {/* ABA COFRE & INSTÂNCIAS */}
      {subTab === "vault" && (
        <div className="space-y-3">
          {vault.definitions.length === 0 ? (
            <div className="space-y-3 rounded-2xl border border-dashed border-[#4a3624] bg-[#18110c] p-6 text-center">
              <p className="text-sm text-[#f3e6d0]">Nenhum artefato criado nesta campanha ainda.</p>
              <div className="flex flex-wrap justify-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    resetEditor("substitute-prepared-spell");
                    setSubTab("create");
                  }}
                  className="rounded-lg bg-[#c45c26] px-3.5 py-2 font-semibold text-white"
                >
                  + Criar Escudo / Substituição Divina
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetEditor("narrative-revelation");
                    setSubTab("create");
                  }}
                  className="rounded-lg border border-[#d4a054]/60 px-3.5 py-2 text-[#f0c36a]"
                >
                  + Criar Relíquia de Revelações
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetEditor("gm-adjudicated");
                    setSubTab("create");
                  }}
                  className="rounded-lg border border-[#3a2a1c] px-3.5 py-2 text-[#b9a48a]"
                >
                  + Criar Arma / Item Único
                </button>
              </div>
            </div>
          ) : (
            vault.definitions.map((def) => {
              const instances = vault.instances.filter((i) => i.definitionId === def.id);
              const hasActiveInstance = instances.some((i) => i.holderKind !== "destroyed");
              return (
                <article
                  key={def.id}
                  className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#1b130e] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-[#f0c36a]">{def.name}</h3>
                        <span className="rounded-full bg-[#2c1f16] px-2 py-0.5 text-[10px] text-[#d4a054]">
                          {CATEGORY_LABELS[def.category]}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            def.state === "active"
                              ? "bg-emerald-900/60 text-emerald-200"
                              : def.state === "draft"
                                ? "bg-amber-900/60 text-amber-200"
                                : "bg-stone-800 text-stone-300"
                          }`}
                        >
                          {STATE_LABELS[def.state]} · rev. {def.revision}
                        </span>
                        <span className="rounded-full border border-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#b9a48a]">
                          {VISIBILITY_LABELS[def.visibility]}
                        </span>
                        {def.uniqueInCampaign && (
                          <span className="rounded-full border border-[#d4a054]/40 px-2 py-0.5 text-[10px] text-[#efc383]">
                            Único na campanha
                          </span>
                        )}
                      </div>
                      {def.descriptionPublic && (
                        <p className="text-xs text-[#e6d7be]">{def.descriptionPublic}</p>
                      )}
                      {def.notesGm && (
                        <p className="rounded-lg border border-amber-800/40 bg-amber-950/25 px-2.5 py-1.5 text-[11px] text-amber-200">
                          <strong>Notas do Mestre (sigilosas):</strong> {def.notesGm}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => startEditDefinition(def)}
                        className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-[#d4a054] hover:border-[#d4a054]"
                      >
                        Editar
                      </button>
                      {def.state === "draft" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handlePublishDefinition(def)}
                          className="rounded-lg bg-emerald-700 px-2.5 py-1 font-medium text-white"
                        >
                          Publicar
                        </button>
                      )}
                      {(!def.uniqueInCampaign || !hasActiveInstance) && def.state !== "retired" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleMintInstance(def)}
                          className="rounded-lg bg-[#c45c26] px-2.5 py-1 font-medium text-white"
                        >
                          + Instanciar no cofre
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Poderes configurados */}
                  {def.powers.length > 0 && (
                    <div className="grid gap-1.5 border-t border-[#2a1f16] pt-2.5">
                      {def.powers.map((p) => (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#140f0c] px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-[#f3e6d0]">{p.name}</span>{" "}
                            <span className="text-[10px] text-[#9b866e]">
                              ({p.kind} · {p.mode === "executable" ? "motor" : "arbitragem"}
                              {p.visibility === "gm-secret" ? " · SECRETO" : ""})
                            </span>
                            {p.descriptionPublic && (
                              <p className="text-[11px] text-[#b9a48a]">{p.descriptionPublic}</p>
                            )}
                          </div>
                          <span className="text-[11px] text-[#d4a054]">
                            {p.useLimit.kind === "unlimited"
                              ? "Usos ilimitados"
                              : `${p.useLimit.maxUses}/${p.useLimit.recharge}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Instâncias */}
                  <div className="space-y-2 border-t border-[#2a1f16] pt-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9b866e]">
                      Instâncias ({instances.length})
                    </p>
                    {instances.length === 0 ? (
                      <p className="text-xs text-[#8f7b65]">Nenhuma instância criada ainda.</p>
                    ) : (
                      instances.map((inst) => (
                        <div
                          key={inst.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs"
                        >
                          <div className="space-y-0.5">
                            <p className="font-medium text-[#f3e6d0]">
                              Portador:{" "}
                              <strong className="text-[#f0c36a]">{inst.holderLabel ?? inst.holderKind}</strong>{" "}
                              · Estado: <span>{inst.equipState}</span> ·{" "}
                              <span>{inst.identified ? "Identificado" : "Não identificado"}</span>
                            </p>
                            <p className="text-[11px] text-[#b9a48a]">
                              Cargas:{" "}
                              {Object.entries(inst.powerCharges).length === 0
                                ? "sem cargas"
                                : Object.entries(inst.powerCharges)
                                    .map(([pid, ch]) =>
                                      ch.max === null ? `${pid}: ∞` : `${pid}: ${ch.remaining}/${ch.max}`,
                                    )
                                    .join(" · ")}{" "}
                              · Descanso #{inst.restEpoch} · Rev. {inst.revision}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {inst.holderKind !== "destroyed" && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setTransferringInstance(inst);
                                  setToHolderKind("hero");
                                  setToHolderId(vault.holders.heroes[0]?.id ?? "");
                                  setTransferEquipState("equipped");
                                  setTransferReason("");
                                }}
                                className="rounded-lg bg-[#c45c26] px-2.5 py-1 text-[11px] font-medium text-white"
                              >
                                Transferir / Revogar
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleInstanceQuickAction(
                                  inst,
                                  { identified: !inst.identified },
                                  inst.identified ? "Marcado como não identificado." : "Artefato identificado!",
                                )
                              }
                              className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-[11px] text-[#d4a054]"
                            >
                              {inst.identified ? "Ocultar identificação" : "Identificar"}
                            </button>
                            {Object.values(inst.powerCharges).some((c) => c.max !== null) && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleInstanceQuickAction(
                                    inst,
                                    { rechargeAll: true },
                                    "Cargas recarregadas manualmente pelo Mestre.",
                                  )
                                }
                                className="rounded-lg border border-emerald-700/60 px-2.5 py-1 text-[11px] text-emerald-300"
                              >
                                Recarregar (Mestre)
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </article>
              );
            })
          )}

          {/* Formulário inline de Transferência / Revogação */}
          {transferringInstance && (
            <form
              onSubmit={handleTransferSubmit}
              className="space-y-3 rounded-2xl border border-[#d4a054] bg-[#241811] p-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#f0c36a]">
                  Transferir / Revogar:{" "}
                  {defById.get(transferringInstance.definitionId)?.name ?? "Artefato"}
                </h3>
                <button
                  type="button"
                  onClick={() => setTransferringInstance(null)}
                  className="text-[#b9a48a] hover:text-white"
                >
                  Fechar
                </button>
              </div>
              <p className="text-[11px] text-[#b9a48a]">
                A transferência é atômica, evita duplicação e preserva integralmente as cargas atuais.
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="text-[#b9a48a]">Destino</span>
                  <select
                    value={toHolderKind}
                    onChange={(e) => {
                      const k = e.target.value as GmArtifactHolderKind;
                      setToHolderKind(k);
                      if (k === "hero") setToHolderId(vault.holders.heroes[0]?.id ?? "");
                      else if (k === "roster") setToHolderId(vault.holders.roster[0]?.id ?? "");
                      else if (k === "npc") setToHolderId(vault.holders.npcs[0]?.id ?? "");
                      else setToHolderId("");
                    }}
                    className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
                  >
                    <option value="hero">Herói (jogador)</option>
                    <option value="roster">Elenco pré-cadastrado</option>
                    <option value="npc">NPC da campanha</option>
                    <option value="vault">Cofre (Mestre)</option>
                    <option value="lost">Perdido</option>
                    <option value="destroyed">Destruído</option>
                  </select>
                </label>

                {(toHolderKind === "hero" || toHolderKind === "roster" || toHolderKind === "npc") && (
                  <label className="space-y-1">
                    <span className="text-[#b9a48a]">Portador específico</span>
                    <select
                      value={toHolderId}
                      onChange={(e) => setToHolderId(e.target.value)}
                      className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
                    >
                      {toHolderKind === "hero" &&
                        vault.holders.heroes.map((h) => (
                          <option key={h.id} value={h.id}>
                            {h.name} ({h.alias} · Nv {h.level})
                          </option>
                        ))}
                      {toHolderKind === "roster" &&
                        vault.holders.roster.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} ({r.playerLabel || "Elenco"} · Nv {r.level})
                          </option>
                        ))}
                      {toHolderKind === "npc" &&
                        vault.holders.npcs.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.name} {n.titleRole ? `(${n.titleRole})` : ""}
                          </option>
                        ))}
                    </select>
                  </label>
                )}

                {(toHolderKind === "hero" || toHolderKind === "roster" || toHolderKind === "npc") && (
                  <label className="space-y-1">
                    <span className="text-[#b9a48a]">Estado de uso</span>
                    <select
                      value={transferEquipState}
                      onChange={(e) => setTransferEquipState(e.target.value as GmArtifactEquipState)}
                      className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
                    >
                      <option value="equipped">Equipado</option>
                      <option value="carried">Na mochila (portado)</option>
                      <option value="stored">Guardado</option>
                    </select>
                  </label>
                )}
              </div>
              <input
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                placeholder="Motivo / nota de auditoria (opcional, ex.: entregue após a batalha)"
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-[#f3e6d0]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTransferringInstance(null)}
                  className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-[#b9a48a]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#c45c26] px-4 py-1.5 font-semibold text-white disabled:opacity-50"
                >
                  Confirmar transferência
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ABA CRIAR / EDITAR ARTEFATO */}
      {subTab === "create" && (
        <form
          onSubmit={handleSaveDefinition}
          className="space-y-4 rounded-2xl border border-[#3a2a1c] bg-[#1b130e] p-5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-[#f0c36a]">
              {editingDef ? `Editar "${editingDef.name}"` : "Novo Artefato da Campanha"}
            </h3>
            {!editingDef && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => resetEditor("substitute-prepared-spell")}
                  className="rounded border border-[#d4a054]/50 px-2.5 py-1 text-[11px] text-[#f0c36a]"
                >
                  Modelo: Substituição Divina
                </button>
                <button
                  type="button"
                  onClick={() => resetEditor("narrative-revelation")}
                  className="rounded border border-[#3a2a1c] px-2.5 py-1 text-[11px] text-[#b9a48a]"
                >
                  Modelo: Relíquia Narrativa
                </button>
                <button
                  type="button"
                  onClick={() => resetEditor("gm-adjudicated")}
                  className="rounded border border-[#3a2a1c] px-2.5 py-1 text-[11px] text-[#b9a48a]"
                >
                  Modelo: Arma / Item Único
                </button>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-[#b9a48a]">Nome do artefato</span>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Escudo Celestial, Orbe da Aurora..."
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              />
            </label>
            <label className="space-y-1">
              <span className="text-[#b9a48a]">Equipamento base SRD (opcional)</span>
              <select
                value={baseItemId}
                onChange={(e) => {
                  const id = e.target.value;
                  setBaseItemId(id);
                  const found = BASE_EQUIPMENT_PRESETS.find((p) => p.id === id);
                  if (found) {
                    setCategory(found.category);
                    setSlot(found.slot);
                  }
                }}
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              >
                {BASE_EQUIPMENT_PRESETS.map((p) => (
                  <option key={p.id || "none"} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#b9a48a]">Categoria</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as GmArtifactCategory)}
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#b9a48a]">Visibilidade</span>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as GmArtifactVisibility)}
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              >
                {Object.entries(VISIBILITY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#b9a48a]">Estado</span>
              <select
                value={state}
                onChange={(e) => setState(e.target.value as GmArtifactState)}
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              >
                <option value="draft">Rascunho</option>
                <option value="active">Ativo na campanha</option>
                <option value="retired">Aposentado</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[#b9a48a]">Ilustração (asset da campanha, opcional)</span>
              <select
                value={artAssetId}
                onChange={(e) => setArtAssetId(e.target.value)}
                className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              >
                <option value="">Sem imagem</option>
                {vault.imageAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.filename} ({a.kind})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-[#b9a48a]">Descrição pública (visível ao portador / quando revelado)</span>
            <textarea
              rows={3}
              value={descriptionPublic}
              onChange={(e) => setDescriptionPublic(e.target.value)}
              className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-amber-300">Notas privadas do Mestre (jamais enviadas a jogadores)</span>
            <textarea
              rows={2}
              value={notesGm}
              onChange={(e) => setNotesGm(e.target.value)}
              className="w-full rounded-lg border border-amber-900/50 bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
            />
          </label>

          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-[#e6d7be]">
              <input
                type="checkbox"
                checked={uniqueInCampaign}
                onChange={(e) => setUniqueInCampaign(e.target.checked)}
                className="accent-[#c45c26]"
              />
              Instância única na campanha (impede duplicatas no banco)
            </label>
            {!editingDef && (
              <label className="flex items-center gap-2 text-[#e6d7be]">
                <input
                  type="checkbox"
                  checked={createInitialInstance}
                  onChange={(e) => setCreateInitialInstance(e.target.checked)}
                  className="accent-[#c45c26]"
                />
                Criar instância inicial no Cofre imediatamente
              </label>
            )}
          </div>

          {/* Poderes tipados */}
          <div className="space-y-3 border-t border-[#2a1f16] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#f0c36a]">Poderes configuráveis ({powers.length})</span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setPowers((prev) => [...prev, makeDefaultPowerDraft("substitute-prepared-spell")])}
                  className="rounded border border-[#d4a054]/50 px-2 py-1 text-[11px] text-[#f0c36a]"
                >
                  + Substituição de Magia
                </button>
                <button
                  type="button"
                  onClick={() => setPowers((prev) => [...prev, makeDefaultPowerDraft("narrative-revelation")])}
                  className="rounded border border-[#3a2a1c] px-2 py-1 text-[11px] text-[#b9a48a]"
                >
                  + Revelação Narrativa
                </button>
                <button
                  type="button"
                  onClick={() => setPowers((prev) => [...prev, makeDefaultPowerDraft("gm-adjudicated")])}
                  className="rounded border border-[#3a2a1c] px-2 py-1 text-[11px] text-[#b9a48a]"
                >
                  + Poder Arbitrado
                </button>
              </div>
            </div>

            {powers.map((p, idx) => (
              <div key={`${p.id}-${idx}`} className="space-y-2.5 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#d4a054]">
                    Poder #{idx + 1} · {p.kind}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPowers((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-red-300 hover:underline"
                  >
                    Remover
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    value={p.name}
                    onChange={(e) =>
                      setPowers((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item)),
                      )
                    }
                    placeholder="Nome do poder"
                    className="rounded border border-[#3a2a1c] bg-[#1b130e] px-2.5 py-1.5 text-[#f3e6d0]"
                  />
                  <select
                    value={p.visibility}
                    onChange={(e) =>
                      setPowers((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, visibility: e.target.value as "public" | "gm-secret" }
                            : item,
                        ),
                      )
                    }
                    className="rounded border border-[#3a2a1c] bg-[#1b130e] px-2.5 py-1.5 text-[#f3e6d0]"
                  >
                    <option value="public">Visível ao portador (quando identificado)</option>
                    <option value="gm-secret">Poder secreto (oculto da API do jogador)</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  value={p.descriptionPublic}
                  onChange={(e) =>
                    setPowers((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, descriptionPublic: e.target.value } : item,
                      ),
                    )
                  }
                  placeholder="Descrição pública do poder"
                  className="w-full rounded border border-[#3a2a1c] bg-[#1b130e] px-2.5 py-1.5 text-[#f3e6d0]"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={p.unlimited}
                      onChange={(e) =>
                        setPowers((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, unlimited: e.target.checked } : item,
                          ),
                        )
                      }
                    />
                    Usos ilimitados
                  </label>
                  {!p.unlimited && (
                    <>
                      <label className="flex items-center gap-1.5">
                        <span>Usos:</span>
                        <input
                          type="number"
                          min={1}
                          max={99}
                          value={p.maxUses}
                          onChange={(e) =>
                            setPowers((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, maxUses: Number(e.target.value) || 1 } : item,
                              ),
                            )
                          }
                          className="w-16 rounded border border-[#3a2a1c] bg-[#1b130e] px-2 py-1 text-[#f3e6d0]"
                        />
                      </label>
                      <select
                        value={p.recharge}
                        onChange={(e) =>
                          setPowers((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    recharge: e.target.value as "long-rest" | "encounter" | "manual",
                                  }
                                : item,
                            ),
                          )
                        }
                        className="rounded border border-[#3a2a1c] bg-[#1b130e] px-2 py-1 text-[#f3e6d0]"
                      >
                        <option value="long-rest">por descanso longo</option>
                        <option value="encounter">por encontro</option>
                        <option value="manual">somente recarga do Mestre</option>
                      </select>
                    </>
                  )}
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={p.requireEquipped}
                      onChange={(e) =>
                        setPowers((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, requireEquipped: e.target.checked } : item,
                          ),
                        )
                      }
                    />
                    Exigir equipado
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={p.disableWhenMelded}
                      onChange={(e) =>
                        setPowers((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, disableWhenMelded: e.target.checked } : item,
                          ),
                        )
                      }
                    />
                    Desativar se fundido em forma alternativa
                  </label>
                </div>

                {p.kind === "substitute-prepared-spell" && (
                  <div className="flex flex-wrap items-center gap-3 border-t border-[#2a1f16] pt-2">
                    <label className="flex items-center gap-1.5">
                      <span>Lista:</span>
                      <select
                        value={p.allowedSpellListId}
                        onChange={(e) =>
                          setPowers((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    allowedSpellListId: e.target.value as EditorPowerDraft["allowedSpellListId"],
                                  }
                                : item,
                            ),
                          )
                        }
                        className="rounded border border-[#3a2a1c] bg-[#1b130e] px-2 py-1 text-[#f3e6d0]"
                      >
                        <option value="cleric">Clérigo (Divino)</option>
                        <option value="druid">Druida</option>
                        <option value="wizard">Mago</option>
                        <option value="paladin">Paladino</option>
                        <option value="ranger">Ranger</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-1.5">
                      <span>Círculo:</span>
                      <select
                        value={p.circleRule}
                        onChange={(e) =>
                          setPowers((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, circleRule: e.target.value as "same-or-lower" | "same-only" }
                                : item,
                            ),
                          )
                        }
                        className="rounded border border-[#3a2a1c] bg-[#1b130e] px-2 py-1 text-[#f3e6d0]"
                      >
                        <option value="same-or-lower">Mesmo círculo ou inferior</option>
                        <option value="same-only">Somente mesmo círculo</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={p.allowDomainSlot}
                        onChange={(e) =>
                          setPowers((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, allowDomainSlot: e.target.checked } : item,
                            ),
                          )
                        }
                      />
                      Permitir slot de domínio
                    </label>
                  </div>
                )}

                {p.kind === "gm-adjudicated" && (
                  <div className="grid gap-2 border-t border-[#2a1f16] pt-2 sm:grid-cols-2">
                    <input
                      value={p.ruleSummaryPt}
                      onChange={(e) =>
                        setPowers((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, ruleSummaryPt: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="Resumo da regra para log de arbitragem"
                      className="rounded border border-[#3a2a1c] bg-[#1b130e] px-2.5 py-1.5 text-[#f3e6d0]"
                    />
                    <input
                      value={p.rollExpr}
                      onChange={(e) =>
                        setPowers((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, rollExpr: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder="Rolagem opcional (ex.: 2d6)"
                      className="rounded border border-[#3a2a1c] bg-[#1b130e] px-2.5 py-1.5 text-[#f3e6d0]"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                resetEditor();
                setSubTab("vault");
              }}
              className="rounded-lg border border-[#3a2a1c] px-3.5 py-2 text-[#b9a48a]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#c45c26] px-4 py-2 font-semibold text-white disabled:opacity-50"
            >
              {editingDef ? "Salvar nova revisão" : "Salvar na Caixa"}
            </button>
          </div>
        </form>
      )}

      {/* ABA REVELAÇÕES NARRATIVAS */}
      {subTab === "revelations" && (
        <div className="space-y-4 text-xs">
          <form
            onSubmit={handleSaveRevelationDraft}
            className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#1b130e] p-4"
          >
            <h3 className="text-sm font-semibold text-[#f0c36a]">
              Preparar Revelação / Visão Privada
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[#b9a48a]">Instância do artefato</span>
                <select
                  value={revInstanceId}
                  onChange={(e) => setRevInstanceId(e.target.value)}
                  className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
                >
                  {vault.instances.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {defById.get(inst.definitionId)?.name ?? "Artefato"} ({inst.holderLabel ?? inst.holderKind})
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[#b9a48a]">Título da visão / pista</span>
                <input
                  required
                  value={revTitle}
                  onChange={(e) => setRevTitle(e.target.value)}
                  placeholder="Ex.: Fragmento do Passado"
                  className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
                />
              </label>
            </div>
            <textarea
              required
              rows={3}
              value={revDraftText}
              onChange={(e) => setRevDraftText(e.target.value)}
              placeholder="Texto privado preparado pelo Mestre (só será visto após confirmação explícita de revelar)."
              className="w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
            />
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[#b9a48a]">Destinatários padrão:</span>
              {playerMembers.length === 0 ? (
                <span className="text-[#8f7b65]">Nenhum jogador na campanha ainda.</span>
              ) : (
                playerMembers.map((m) => (
                  <label key={m.userId} className="flex items-center gap-1.5 text-[#e6d7be]">
                    <input
                      type="checkbox"
                      checked={revAudience.includes(m.userId)}
                      onChange={(e) =>
                        setRevAudience((prev) =>
                          e.target.checked
                            ? [...prev, m.userId]
                            : prev.filter((id) => id !== m.userId),
                        )
                      }
                    />
                    {m.alias}
                  </label>
                ))
              )}
              <select
                value={revAssetId}
                onChange={(e) => setRevAssetId(e.target.value)}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              >
                <option value="">Sem ilustração anexa</option>
                {vault.imageAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.filename}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy || !revInstanceId}
                className="rounded-lg bg-[#c45c26] px-4 py-1.5 font-semibold text-white disabled:opacity-50"
              >
                Salvar rascunho secreto
              </button>
            </div>
          </form>

          <div className="space-y-2">
            {vault.revelations.map((rev) => (
              <div
                key={rev.id}
                className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#f0c36a]">{rev.title}</p>
                    <p className="text-[11px] text-[#9b866e]">
                      Status: {rev.status} · Destinatários: {rev.audienceUserIds.length} · Revogados:{" "}
                      {rev.revokedUserIds.length}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    {rev.status !== "revealed" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handlePublishRevelation(
                            rev.id,
                            rev.instanceId,
                            rev.audienceUserIds.length > 0
                              ? rev.audienceUserIds
                              : playerMembers.map((m) => m.userId),
                            rev.revision,
                          )
                        }
                        className="rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-medium text-white"
                      >
                        Confirmar revelação
                      </button>
                    )}
                    {rev.status === "revealed" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRevokeRevelation(rev.id, rev.instanceId, rev.revision)}
                        className="rounded border border-red-700/60 px-2.5 py-1 text-[11px] text-red-300"
                      >
                        Revogar leitura futura
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-[#e6d7be]">{rev.draftText}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ABA HISTÓRICO DE CUSTÓDIA */}
      {subTab === "log" && (
        <div className="space-y-1.5 rounded-2xl border border-[#3a2a1c] bg-[#18110d] p-4 text-xs">
          {vault.custodyLog.length === 0 ? (
            <p className="text-[#8f7b65]">Nenhum registro de auditoria ainda.</p>
          ) : (
            vault.custodyLog.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#2a1f16] py-1.5 last:border-b-0"
              >
                <p className="text-[#e6d7be]">
                  <span className="mr-2 rounded bg-[#2c1f16] px-1.5 py-0.5 text-[10px] text-[#d4a054]">
                    {entry.action}
                  </span>
                  {entry.summary}
                </p>
                <span className="text-[10px] text-[#8f7b65]">
                  {new Date(entry.createdAt).toLocaleString("pt-BR")}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
