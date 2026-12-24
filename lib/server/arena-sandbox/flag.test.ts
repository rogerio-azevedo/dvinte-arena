import { afterEach, describe, expect, test } from "vitest";
import {
  isArenaCampaignSandboxAllowedForUser,
  isArenaCampaignSandboxEnabled,
} from "./flag";

const origEnabled = process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED;
const origAllowlist = process.env.ARENA_CAMPAIGN_SANDBOX_ALLOWLIST;

afterEach(() => {
  if (origEnabled === undefined) delete process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED;
  else process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED = origEnabled;
  if (origAllowlist === undefined) delete process.env.ARENA_CAMPAIGN_SANDBOX_ALLOWLIST;
  else process.env.ARENA_CAMPAIGN_SANDBOX_ALLOWLIST = origAllowlist;
});

describe("arena-sandbox feature flag & pilot allowlist", () => {
  test("fails closed by default when env var is unset or false", () => {
    delete process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED;
    delete process.env.ARENA_CAMPAIGN_SANDBOX_ALLOWLIST;
    expect(isArenaCampaignSandboxEnabled()).toBe(false);
    expect(isArenaCampaignSandboxAllowedForUser("u1", "a@example.invalid")).toBe(false);

    process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED = "false";
    expect(isArenaCampaignSandboxEnabled()).toBe(false);
    expect(isArenaCampaignSandboxAllowedForUser("u1", "a@example.invalid")).toBe(false);
  });

  test("enables globally when ARENA_CAMPAIGN_SANDBOX_ENABLED=true and allowlist is unset", () => {
    process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED = "true";
    delete process.env.ARENA_CAMPAIGN_SANDBOX_ALLOWLIST;
    expect(isArenaCampaignSandboxEnabled()).toBe(true);
    expect(isArenaCampaignSandboxAllowedForUser("any-user", "any@example.invalid")).toBe(true);
  });

  test("restricts to allowlisted userIds or emails during pilot homologation", () => {
    process.env.ARENA_CAMPAIGN_SANDBOX_ENABLED = "true";
    process.env.ARENA_CAMPAIGN_SANDBOX_ALLOWLIST = "user_pilot_1, Pilot@Example.Invalid";
    expect(isArenaCampaignSandboxAllowedForUser("user_pilot_1", "other@example.invalid")).toBe(true);
    expect(isArenaCampaignSandboxAllowedForUser("user_other", "pilot@example.invalid")).toBe(true);
    expect(isArenaCampaignSandboxAllowedForUser("user_other", "outsider@example.invalid")).toBe(false);
  });
});
