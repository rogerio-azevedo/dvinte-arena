export function isGmCampaignEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = env.GM_CAMPAIGN_ENABLED?.trim().toLowerCase();
  if (raw === "false" || raw === "0" || raw === "off") return false;
  if (raw === "true" || raw === "1" || raw === "on") return true;
  return env.NODE_ENV !== "production";
}

export function isGmArtifactsEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isGmCampaignEnabled(env)) return false;
  const raw = env.GM_ARTIFACTS_ENABLED?.trim().toLowerCase();
  if (raw === "false" || raw === "0" || raw === "off") return false;
  if (raw === "true" || raw === "1" || raw === "on") return true;
  return env.NODE_ENV !== "production";
}

/**
 * Vinculação/desvinculação de fichas pré-cadastradas a membros ativos da campanha e convite
 * direcionado de vinculação — fail-closed em TODOS os ambientes (desligado por padrão até
 * ativação explícita via GM_HERO_BINDING_ENABLED=true).
 *
 * Política de rollback:
 * - Antes de qualquer arquivamento em `gm_hero` (Step 1, flag OFF): rollback de binário/schema
 *   para 0027 é seguro mediante guarda `scripts/db/rollback-0028-guard.sql`.
 * - Depois que existir ao menos 1 `gm_hero` arquivado (Step 2, pós-ativação): o rollback seguro
 *   obrigatório é o kill-switch `GM_HERO_BINDING_ENABLED=false` mantendo código 0028-aware + schema 0028.
 */
export function isGmHeroBindingEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isGmCampaignEnabled(env)) return false;
  const raw = env.GM_HERO_BINDING_ENABLED?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "on";
}

/**
 * Controle temporário de PC de jogador ausente (Manual Mestre / IA local) — fail-closed em TODOS
 * os ambientes (desligado por padrão até ativação explícita via GM_PC_TEMPORARY_CONTROL_ENABLED=true).
 * Quando desligado ou em rollback, bloqueia criação e execução de leases sem alterar gmHero.ownerId.
 */
export function isGmPcTemporaryControlEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isGmCampaignEnabled(env)) return false;
  const raw = env.GM_PC_TEMPORARY_CONTROL_ENABLED?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "on";
}

export function isGmCampaignAllowedForUser(userId: string, email?: string | null): boolean {
  if (!isGmCampaignEnabled()) return false;
  const allowlist = process.env.GM_CAMPAIGN_ALLOWLIST?.trim();
  if (!allowlist) return true;
  const entries = new Set(
    allowlist
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
  if (entries.has(userId.toLowerCase())) return true;
  if (email && entries.has(email.toLowerCase())) return true;
  return false;
}
