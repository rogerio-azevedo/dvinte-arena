import { NextRequest } from "next/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import { DELETE, GET, POST } from "./route";

vi.mock("@/lib/server/session", () => ({
  getSessionUser: vi.fn(async () => null),
}));

afterEach(() => {
  delete process.env.ANIMAL_COMPANIONS_ENABLED;
  delete process.env.ANIMAL_COMPANIONS_ALLOWLIST;
});

describe("/api/companions — fail-closed e autenticação", () => {
  test("retorna 503 FEATURE_DISABLED em GET/POST/DELETE quando a feature flag está desligada", async () => {
    const getRes = await GET(
      new NextRequest("http://localhost/api/companions?ownerContext=gm_hero&ownerEntityId=hero-1"),
    );
    expect(getRes.status).toBe(503);
    expect(await getRes.json()).toMatchObject({ code: "FEATURE_DISABLED" });

    const postRes = await POST(
      new NextRequest("http://localhost/api/companions", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    );
    expect(postRes.status).toBe(503);

    const delRes = await DELETE(
      new NextRequest("http://localhost/api/companions", {
        method: "DELETE",
        body: JSON.stringify({ companionId: "comp-1" }),
      }),
    );
    expect(delRes.status).toBe(503);
  });

  test("retorna 401 quando habilitada mas sem sessão autenticada", async () => {
    process.env.ANIMAL_COMPANIONS_ENABLED = "true";
    const getRes = await GET(
      new NextRequest("http://localhost/api/companions?ownerContext=gm_hero&ownerEntityId=hero-1"),
    );
    expect(getRes.status).toBe(401);
  });
});
