import { describe, expect, it } from "vitest";
import {
  getMcpAllowedOriginHostnames,
  getMcpIssuerUrl,
  getMcpResourceUrl,
  isCimdMetadataUrlAllowed,
  isMcpAllowedForUser,
  isMcpAuthSurfacePath,
  isMcpEnabled,
  isMcpLiveSessionAllowedForUser,
  isMcpLiveSessionEnabled,
} from "./config";

describe("gm-copilot config & fail-closed policies", () => {
  it("MCP_ENABLED é default false em todos ambientes", () => {
    expect(isMcpEnabled({})).toBe(false);
    expect(isMcpEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(isMcpEnabled({ NODE_ENV: "production" })).toBe(false);
    expect(isMcpEnabled({ MCP_ENABLED: "false" })).toBe(false);
    expect(isMcpEnabled({ MCP_ENABLED: "0" })).toBe(false);
    expect(isMcpEnabled({ MCP_ENABLED: "true" })).toBe(true);
    expect(isMcpEnabled({ MCP_ENABLED: "1" })).toBe(true);
  });

  it("MCP_PILOT_ALLOWLIST é fail-closed em produção quando ausente ou vazia", () => {
    expect(
      isMcpAllowedForUser("u-1", "gm@example.com", {
        NODE_ENV: "production",
        GM_CAMPAIGN_ENABLED: "true",
        MCP_ENABLED: "true",
      }),
    ).toBe(false);

    expect(
      isMcpAllowedForUser("u-1", "gm@example.com", {
        NODE_ENV: "production",
        GM_CAMPAIGN_ENABLED: "true",
        MCP_ENABLED: "true",
        MCP_PILOT_ALLOWLIST: "   ",
      }),
    ).toBe(false);

    expect(
      isMcpAllowedForUser("u-1", "gm@example.com", {
        NODE_ENV: "production",
        GM_CAMPAIGN_ENABLED: "true",
        MCP_ENABLED: "true",
        MCP_PILOT_ALLOWLIST: "outro@example.com",
      }),
    ).toBe(false);

    expect(
      isMcpAllowedForUser("u-1", "gm@example.com", {
        NODE_ENV: "production",
        GM_CAMPAIGN_ENABLED: "true",
        MCP_ENABLED: "true",
        MCP_PILOT_ALLOWLIST: "gm@example.com",
      }),
    ).toBe(true);
  });

  it("exige URL canônica segura em MCP_RESOURCE_URL e bloqueia HTTP remoto/query/credenciais", () => {
    expect(
      getMcpResourceUrl({ NODE_ENV: "production" }),
    ).toBe("https://www.dvinte.app.br/api/mcp");
    expect(
      getMcpIssuerUrl({ NODE_ENV: "production" }),
    ).toBe("https://www.dvinte.app.br/api/auth");

    expect(
      getMcpResourceUrl({
        NODE_ENV: "development",
        MCP_RESOURCE_URL: "http://localhost:3000/api/mcp/",
      }),
    ).toBe("http://localhost:3000/api/mcp");

    expect(() =>
      getMcpResourceUrl({ MCP_RESOURCE_URL: "http://evil.example/api/mcp" }),
    ).toThrow();
    expect(() =>
      getMcpResourceUrl({ MCP_RESOURCE_URL: "https://www.dvinte.app.br/api/mcp?foo=bar" }),
    ).toThrow();
    expect(() =>
      getMcpResourceUrl({ MCP_RESOURCE_URL: "https://user:pass@www.dvinte.app.br/api/mcp" }),
    ).toThrow();
  });

  it("restringe URLs CIMD contra HTTP, raiz sem path, credenciais e allowlist opcional", () => {
    expect(isCimdMetadataUrlAllowed("http://chatgpt.com/oauth/client.json")).toBe(false);
    expect(isCimdMetadataUrlAllowed("https://chatgpt.com/")).toBe(false);
    expect(isCimdMetadataUrlAllowed("https://user:pw@chatgpt.com/oauth/client.json")).toBe(false);
    expect(isCimdMetadataUrlAllowed("https://chatgpt.com/oauth/client.json#frag")).toBe(false);
    expect(isCimdMetadataUrlAllowed("https://chatgpt.com/oauth/client.json")).toBe(true);

    const restrictedEnv = { MCP_ALLOWED_CIMD_ORIGINS: "https://chatgpt.com" };
    expect(
      isCimdMetadataUrlAllowed("https://chatgpt.com/oauth/client.json", restrictedEnv),
    ).toBe(true);
    expect(
      isCimdMetadataUrlAllowed("https://attacker.example/client.json", restrictedEnv),
    ).toBe(false);
  });

  it("identifica corretamente superfície OAuth/MCP sob /api/auth sem bloquear login web", () => {
    expect(isMcpAuthSurfacePath("/api/auth/oauth2/authorize")).toBe(true);
    expect(isMcpAuthSurfacePath("/api/auth/oauth2/token")).toBe(true);
    expect(isMcpAuthSurfacePath("/api/auth/jwks")).toBe(true);
    expect(isMcpAuthSurfacePath("/api/auth/sign-in/email")).toBe(false);
    expect(isMcpAuthSurfacePath("/api/auth/callback/google")).toBe(false);
    expect(isMcpAuthSurfacePath("/api/auth/get-session")).toBe(false);
  });

  it("não libera localhost em Origin allowlist de produção", () => {
    const prodOrigins = getMcpAllowedOriginHostnames({ NODE_ENV: "production" });
    expect(prodOrigins).toContain("www.dvinte.app.br");
    expect(prodOrigins).not.toContain("localhost");
    expect(prodOrigins).not.toContain("127.0.0.1");
  });

  it("MCP_LIVE_SESSION_ENABLED é fail-closed por padrão e exige MCP_ENABLED=true", () => {
    expect(isMcpLiveSessionEnabled({})).toBe(false);
    expect(isMcpLiveSessionEnabled({ MCP_ENABLED: "true" })).toBe(false);
    expect(isMcpLiveSessionEnabled({ MCP_LIVE_SESSION_ENABLED: "true" })).toBe(false);
    expect(
      isMcpLiveSessionEnabled({ MCP_ENABLED: "true", MCP_LIVE_SESSION_ENABLED: "true" }),
    ).toBe(true);

    expect(
      isMcpLiveSessionAllowedForUser("u-1", "gm@example.com", {
        NODE_ENV: "production",
        GM_CAMPAIGN_ENABLED: "true",
        MCP_ENABLED: "true",
        MCP_LIVE_SESSION_ENABLED: "true",
      }),
    ).toBe(false);

    expect(
      isMcpLiveSessionAllowedForUser("u-1", "gm@example.com", {
        NODE_ENV: "production",
        GM_CAMPAIGN_ENABLED: "true",
        MCP_ENABLED: "true",
        MCP_LIVE_SESSION_ENABLED: "true",
        MCP_PILOT_ALLOWLIST: "gm@example.com",
      }),
    ).toBe(true);
  });
});
