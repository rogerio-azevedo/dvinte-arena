/**
 * Feature flag servidor fail-closed para personagens de campanha na Arena Sandbox.
 * Permanece desligada por padrão até ativação explícita via variável de ambiente.
 */
export function isArenaCampaignSandboxEnabled(): boolean {
  const raw = process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "on";
}

/**
 * Permite homologação controlada por allowlist (userId ou e-mail, separado por vírgula)
 * via `ARENA_CAMPAIGN_SANDBOX_ALLOWLIST` antes de liberar para todos os jogadores.
 * Nunca substitui validação de ownership por `user.id`.
 */
export function isArenaCampaignSandboxAllowedForUser(
  userId: string,
  email?: string | null,
): boolean {
  if (!isArenaCampaignSandboxEnabled()) return false;
  const allowlist = process.env.ARENA_CAMPAIGN_SANDBOX_ALLOWLIST?.trim();
  if (!allowlist) return true;
  const entries = new Set(
    allowlist
      .split(",")
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  );
  if (entries.has(userId.toLowerCase())) return true;
  if (email && entries.has(email.toLowerCase())) return true;
  return false;
}
