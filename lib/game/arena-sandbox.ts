export type PlayableHeroRef =
  | { kind: "account-character"; characterId: string }
  | { kind: "campaign-hero"; campaignId: string; heroId: string };

export type ArenaProgressionPolicy = "legacy-persistent" | "sandbox";

export type ArenaParticipantSourceKind = PlayableHeroRef["kind"];

export const SANDBOX_INSTANCE_PREFIX = "sbx_" as const;
export const SANDBOX_ARTIFACT_ITEM_PREFIX = "sbx-artifact:" as const;
export const SANDBOX_INVENTORY_INSTANCE_PREFIX = "sbx-item:" as const;

export const SANDBOX_GLOBAL_NOTICE =
  "XP, saques, dinheiro, consumo e alterações desta partida não serão gravados nos personagens oficiais.";

export const SANDBOX_END_NOTICE =
  "Nenhuma mudança foi salva na campanha ou nos personagens oficiais.";

export const SANDBOX_TRAINING_BADGE = "Treino · sem progresso permanente";

export function isSandboxInstanceId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith(SANDBOX_INSTANCE_PREFIX);
}

export function isSandboxLocalItemId(id: string | null | undefined): boolean {
  return (
    typeof id === "string" &&
    (id.startsWith(SANDBOX_ARTIFACT_ITEM_PREFIX) ||
      id.startsWith(SANDBOX_INVENTORY_INSTANCE_PREFIX))
  );
}

export function isArenaProgressionPolicy(
  value: unknown,
): value is ArenaProgressionPolicy {
  return value === "legacy-persistent" || value === "sandbox";
}

export function heroRefKey(ref: PlayableHeroRef): string {
  return ref.kind === "account-character"
    ? `account:${ref.characterId}`
    : `campaign:${ref.campaignId}:${ref.heroId}`;
}

export function sameHeroRef(
  a: PlayableHeroRef | null | undefined,
  b: PlayableHeroRef | null | undefined,
): boolean {
  if (!a || !b) return false;
  if (a.kind !== b.kind) return false;
  if (a.kind === "account-character" && b.kind === "account-character") {
    return a.characterId === b.characterId;
  }
  if (a.kind === "campaign-hero" && b.kind === "campaign-hero") {
    return a.campaignId === b.campaignId && a.heroId === b.heroId;
  }
  return false;
}

/**
 * Política de sala mista (P0): qualquer participante com personagem de campanha
 * coloca a sala/run inteira em Arena Sandbox.
 */
export function deriveLobbyProgressionPolicy(
  refs: Iterable<PlayableHeroRef | null | undefined>,
): ArenaProgressionPolicy {
  for (const ref of refs) {
    if (ref?.kind === "campaign-hero") return "sandbox";
  }
  return "legacy-persistent";
}

export function isMixedSandboxComposition(
  refs: Iterable<PlayableHeroRef | null | undefined>,
): boolean {
  let hasCampaign = false;
  let hasAccount = false;
  for (const ref of refs) {
    if (ref?.kind === "campaign-hero") hasCampaign = true;
    else if (ref?.kind === "account-character") hasAccount = true;
  }
  return hasCampaign && hasAccount;
}

const VALID_ID = /^[a-zA-Z0-9:_-]{1,120}$/;

function isSafeNonSandboxId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    VALID_ID.test(value) &&
    !isSandboxInstanceId(value)
  );
}

/**
 * Interpreta o payload de seleção de herói no lobby ou treino local.
 * - Aceita `{ heroRef: PlayableHeroRef }` (contrato tipado).
 * - Mantém compatibilidade temporária com `{ characterId: string }`,
 *   interpretando-o EXCLUSIVAMENTE como `account-character` (nunca adivinha tipo por ID).
 * - Rejeita objetos JSON arbitrários, campos extras e IDs de instância sandbox (`sbx_*`).
 */
export function parsePlayableHeroRef(
  input: unknown,
): { ok: true; ref: PlayableHeroRef } | { ok: false; error: string } {
  if (typeof input === "string") {
    if (!isSafeNonSandboxId(input)) {
      return { ok: false, error: "Identificador de personagem inválido." };
    }
    return { ok: true, ref: { kind: "account-character", characterId: input } };
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Seleção de personagem inválida." };
  }
  const obj = input as Record<string, unknown>;

  if ("heroRef" in obj) {
    const keys = Object.keys(obj);
    if (keys.some((k) => k !== "heroRef")) {
      return { ok: false, error: "Campos não permitidos na seleção de personagem." };
    }
    return parseHeroRefObject(obj.heroRef);
  }

  if ("kind" in obj) {
    return parseHeroRefObject(obj);
  }

  if ("characterId" in obj) {
    const keys = Object.keys(obj);
    if (keys.some((k) => k !== "characterId")) {
      return { ok: false, error: "Campos não permitidos na seleção de personagem." };
    }
    if (!isSafeNonSandboxId(obj.characterId)) {
      return { ok: false, error: "Identificador de personagem inválido." };
    }
    return {
      ok: true,
      ref: { kind: "account-character", characterId: obj.characterId },
    };
  }

  return { ok: false, error: "Seleção de personagem incompleta." };
}

function parseHeroRefObject(
  raw: unknown,
): { ok: true; ref: PlayableHeroRef } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Referência de personagem inválida." };
  }
  const value = raw as Record<string, unknown>;
  const keys = Object.keys(value);
  if (value.kind === "account-character") {
    if (keys.some((k) => k !== "kind" && k !== "characterId")) {
      return { ok: false, error: "Campos inválidos na referência de personagem." };
    }
    if (!isSafeNonSandboxId(value.characterId)) {
      return { ok: false, error: "Identificador de personagem inválido." };
    }
    return {
      ok: true,
      ref: { kind: "account-character", characterId: value.characterId },
    };
  }
  if (value.kind === "campaign-hero") {
    if (
      keys.some((k) => k !== "kind" && k !== "campaignId" && k !== "heroId")
    ) {
      return { ok: false, error: "Campos inválidos na referência de campanha." };
    }
    if (!isSafeNonSandboxId(value.campaignId) || !isSafeNonSandboxId(value.heroId)) {
      return { ok: false, error: "Identificador de personagem de campanha inválido." };
    }
    return {
      ok: true,
      ref: {
        kind: "campaign-hero",
        campaignId: value.campaignId,
        heroId: value.heroId,
      },
    };
  }
  return { ok: false, error: "Origem de personagem desconhecida." };
}

export interface SelectableCampaignHeroSummary {
  ref: { kind: "campaign-hero"; campaignId: string; heroId: string };
  name: string;
  raceId: string;
  classId: string;
  classes?: { classId: string; level: number; advancesClassId?: string }[];
  level: number;
  campaignTitle: string;
  tokenId?: string;
  portrait?: import("@/lib/rules/types").CharacterPortrait;
  sourceRevision: string;
  activeCompanion?: {
    name: string;
    speciesId: string;
    speciesLabelPt: string;
    miniId: string;
  };
}
