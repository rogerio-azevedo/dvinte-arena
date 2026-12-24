/**
 * Feature flag servidor fail-closed para personagens de campanha na Arena Sandbox.
 * Permanece desligada por padrão até ativação explícita via variável de ambiente.
 */
export function isArenaCampaignSandboxEnabled(): boolean {
  const raw = process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "on";
}
