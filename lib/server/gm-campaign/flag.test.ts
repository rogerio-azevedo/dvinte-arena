import { describe, expect, it } from "vitest";
import { isGmHeroBindingEnabled } from "./flag";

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
