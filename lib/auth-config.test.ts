import { betterAuth } from "better-auth";
import { describe, expect, test } from "vitest";
import { buildAuthBaseURLConfig, DEFAULT_PRODUCTION_AUTH_URL } from "./auth-config";

function createTestAuth(env: Record<string, string | undefined>) {
  return betterAuth({
    secret: "test-secret-with-more-than-32-characters-for-vitest",
    baseURL: buildAuthBaseURLConfig(env),
    socialProviders: {
      google: {
        clientId: "test-google-client-id",
        clientSecret: "test-google-client-secret",
      },
    },
    advanced: {
      trustedProxyHeaders: true,
    },
  });
}

describe("buildAuthBaseURLConfig", () => {
  test("allows both www.dvinte.app.br and dvinte-arena.vercel.app in production", () => {
    const config = buildAuthBaseURLConfig({
      NODE_ENV: "production",
      BETTER_AUTH_URL: "https://dvinte-arena.vercel.app",
    });

    expect(config.allowedHosts).toContain("www.dvinte.app.br");
    expect(config.allowedHosts).toContain("dvinte.app.br");
    expect(config.allowedHosts).toContain("dvinte-arena.vercel.app");
    expect(config.allowedHosts).not.toContain("localhost:*");
    expect(config.fallback).toBe("https://dvinte-arena.vercel.app");
  });

  test("defaults production fallback to https://www.dvinte.app.br", () => {
    const config = buildAuthBaseURLConfig({ NODE_ENV: "production" });
    expect(config.fallback).toBe(DEFAULT_PRODUCTION_AUTH_URL);
  });

  test("includes localhost hosts in development", () => {
    const config = buildAuthBaseURLConfig({ NODE_ENV: "development" });
    expect(config.allowedHosts).toContain("localhost:*");
    expect(config.allowedHosts).toContain("127.0.0.1:*");
    expect(config.fallback).toBe("http://localhost:3000");
  });

  test("keeps Google redirect_uri on www.dvinte.app.br even if BETTER_AUTH_URL points elsewhere", async () => {
    const auth = createTestAuth({
      NODE_ENV: "production",
      BETTER_AUTH_URL: "https://dvinte-arena.vercel.app",
    });

    const response = await auth.handler(
      new Request("https://www.dvinte.app.br/api/auth/sign-in/social", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://www.dvinte.app.br",
          host: "www.dvinte.app.br",
          "x-forwarded-host": "www.dvinte.app.br",
          "x-forwarded-proto": "https",
          cookie: "existing=1",
        },
        body: JSON.stringify({
          provider: "google",
          callbackURL: "/characters",
          errorCallbackURL: "/entrar?next=%2Fcharacters",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as { url: string; redirect: boolean };
    expect(body.redirect).toBe(true);
    const googleUrl = new URL(body.url);
    expect(googleUrl.searchParams.get("redirect_uri")).toBe(
      "https://www.dvinte.app.br/api/auth/callback/google",
    );
    expect(response.headers.get("set-cookie")).toContain("better-auth.");
  });

  test("keeps Google redirect_uri on dvinte-arena.vercel.app when accessed there", async () => {
    const auth = createTestAuth({
      NODE_ENV: "production",
      BETTER_AUTH_URL: "https://www.dvinte.app.br",
    });

    const response = await auth.handler(
      new Request("https://dvinte-arena.vercel.app/api/auth/sign-in/social", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://dvinte-arena.vercel.app",
          host: "dvinte-arena.vercel.app",
          "x-forwarded-host": "dvinte-arena.vercel.app",
          "x-forwarded-proto": "https",
          cookie: "existing=1",
        },
        body: JSON.stringify({
          provider: "google",
          callbackURL: "/",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as { url: string };
    const googleUrl = new URL(body.url);
    expect(googleUrl.searchParams.get("redirect_uri")).toBe(
      "https://dvinte-arena.vercel.app/api/auth/callback/google",
    );
  });

  test("falls back to canonical domain for untrusted hosts", async () => {
    const auth = createTestAuth({
      NODE_ENV: "production",
      BETTER_AUTH_URL: "https://www.dvinte.app.br",
    });

    const response = await auth.handler(
      new Request("https://evil.example.com/api/auth/sign-in/social", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example.com",
          host: "evil.example.com",
        },
        body: JSON.stringify({
          provider: "google",
          callbackURL: "/",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as { url: string };
    const googleUrl = new URL(body.url);
    expect(googleUrl.searchParams.get("redirect_uri")).toBe(
      "https://www.dvinte.app.br/api/auth/callback/google",
    );
  });
});
