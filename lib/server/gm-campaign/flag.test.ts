import { describe, expect, it } from "vitest";
import { isGmHeroBindingEnabled, isGmHeroBindingEnabledForCampaign } from "./flag";

describe("isGmHeroBindingEnabled — fail-closed OFF por padrão em todos os ambientes", () => {
  it("permanece OFF quando não definido em development, test e production", () => {
    expect(isGmHeroBindingEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(isGmHeroBindingEnabled({ NODE_ENV: "test" })).toBe(false);
    expect(isGmHeroBindingEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(
      isGmHeroBindingEnabled({ NODE_ENV: "production", GM_CAMPAIGN_ENABLED: "true" }),
    ).toBe(false);
  });

  it("permanece OFF quando GM_CAMPAIGN_ENABLED=false mesmo se GM_HERO_BINDING_ENABLED=true", () => {
    expect(
      isGmHeroBindingEnabled({
        NODE_ENV: "production",
        GM_CAMPAIGN_ENABLED: "false",
        GM_HERO_BINDING_ENABLED: "true",
      }),
    ).toBe(false);
  });

  it("retorna OFF para valores de kill-switch explícitos (false/0/off/vazio)", () => {
    for (const val of ["false", "0", "off", "", "no", "FALSE"]) {
      expect(
        isGmHeroBindingEnabled({
          NODE_ENV: "production",
          GM_CAMPAIGN_ENABLED: "true",
          GM_HERO_BINDING_ENABLED: val,
        }),
      ).toBe(false);
    }
  });

  it("ativa apenas quando GM_CAMPAIGN_ENABLED ativo e GM_HERO_BINDING_ENABLED explícito (true/1/on)", () => {
    for (const val of ["true", "1", "on", "TRUE", " On "]) {
      expect(
        isGmHeroBindingEnabled({
          NODE_ENV: "production",
          GM_CAMPAIGN_ENABLED: "true",
          GM_HERO_BINDING_ENABLED: val,
        }),
      ).toBe(true);
    }
  });
});

describe("isGmHeroBindingEnabledForCampaign — escopo seguro por campanha (GM_HERO_BINDING_CAMPAIGN_ALLOWLIST)", () => {
  const CINZAS = "aca83f18-6cc4-4232-adc8-dcf10b912a2c";
  const OTHER = "11111111-2222-4333-8444-555555555555";

  it("permanece OFF mesmo se a campanha estiver na allowlist quando GM_HERO_BINDING_ENABLED está OFF", () => {
    expect(
      isGmHeroBindingEnabledForCampaign(CINZAS, {
        NODE_ENV: "production",
        GM_CAMPAIGN_ENABLED: "true",
        GM_HERO_BINDING_ENABLED: "false",
        GM_HERO_BINDING_CAMPAIGN_ALLOWLIST: CINZAS,
      }),
    ).toBe(false);
  });

  it("libera exclusivamente campanhas listadas na allowlist (case-insensitive) e bloqueia demais campanhas", () => {
    const env = {
      NODE_ENV: "production",
      GM_CAMPAIGN_ENABLED: "true",
      GM_HERO_BINDING_ENABLED: "true",
      GM_HERO_BINDING_CAMPAIGN_ALLOWLIST: `  ${CINZAS.toUpperCase()} , `,
    };
    expect(isGmHeroBindingEnabledForCampaign(CINZAS, env)).toBe(true);
    expect(isGmHeroBindingEnabledForCampaign(OTHER, env)).toBe(false);
    expect(isGmHeroBindingEnabledForCampaign("", env)).toBe(false);
  });

  it("mantém liberação global quando GM_HERO_BINDING_ENABLED=true e allowlist vazia/ausente", () => {
    const env = {
      NODE_ENV: "production",
      GM_CAMPAIGN_ENABLED: "true",
      GM_HERO_BINDING_ENABLED: "true",
    };
    expect(isGmHeroBindingEnabledForCampaign(CINZAS, env)).toBe(true);
    expect(isGmHeroBindingEnabledForCampaign(OTHER, env)).toBe(true);
  });
});
