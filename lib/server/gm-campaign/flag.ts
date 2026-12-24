export function isGmCampaignEnabled(): boolean {
  const raw = process.env.GM_CAMPAIGN_ENABLED?.trim().toLowerCase();
  if (raw === "false" || raw === "0" || raw === "off") return false;
  if (raw === "true" || raw === "1" || raw === "on") return true;
  return process.env.NODE_ENV !== "production";
}

export function isGmArtifactsEnabled(): boolean {
  if (!isGmCampaignEnabled()) return false;
  const raw = process.env.GM_ARTIFACTS_ENABLED?.trim().toLowerCase();
  if (raw === "false" || raw === "0" || raw === "off") return false;
  if (raw === "true" || raw === "1" || raw === "on") return true;
  return process.env.NODE_ENV !== "production";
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
