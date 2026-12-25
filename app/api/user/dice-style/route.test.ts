import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DiceCustomization } from "@/lib/dice3d/styles";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  getUserDiceStyle: vi.fn(),
  saveUserDiceStyle: vi.fn(),
}));

vi.mock("@/lib/server/session", () => ({
  getSessionUser: mocks.getSessionUser,
}));

vi.mock("@/lib/server/dice-styles", () => ({
  getUserDiceStyle: mocks.getUserDiceStyle,
  saveUserDiceStyle: mocks.saveUserDiceStyle,
}));

import { GET, PUT } from "./route";

const SAMPLE_STYLE: DiceCustomization = {
  all: {
    diceColor: "#121736",
    labelColor: "#f7e3a1",
    pattern: "galaxy",
    patternColor: "#8b5cf6",
    finish: "gloss",
  },
  bySides: {
    20: {
      diceColor: "#17131a",
      labelColor: "#ffe099",
      pattern: "crackle",
      patternColor: "#ff5a1f",
      finish: "metallic",
    },
  },
};

describe("/api/user/dice-style route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET returns unauthenticated null style without 401 noise for guests", async () => {
    mocks.getSessionUser.mockResolvedValue(null);
    const res = await GET(new Request("http://localhost/api/user/dice-style"));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      style: null,
      authenticated: false,
    });
    expect(mocks.getUserDiceStyle).not.toHaveBeenCalled();
  });

  it("GET returns the authenticated user's persisted dice style", async () => {
    mocks.getSessionUser.mockResolvedValue({
      id: "user-1",
      name: "Alice",
      email: "alice@example.com",
    });
    mocks.getUserDiceStyle.mockResolvedValue(SAMPLE_STYLE);

    const res = await GET(new Request("http://localhost/api/user/dice-style"));
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      style: SAMPLE_STYLE,
      authenticated: true,
    });
    expect(mocks.getUserDiceStyle).toHaveBeenCalledWith("user-1");
  });

  it("PUT returns 401 when unauthenticated", async () => {
    mocks.getSessionUser.mockResolvedValue(null);
    const res = await PUT(
      new Request("http://localhost/api/user/dice-style", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ style: SAMPLE_STYLE }),
      }),
    );
    expect(res.status).toBe(401);
  });

  it("PUT rejects invalid hex colors with 400", async () => {
    mocks.getSessionUser.mockResolvedValue({
      id: "user-1",
      name: "Alice",
      email: "alice@example.com",
    });
    const res = await PUT(
      new Request("http://localhost/api/user/dice-style", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          style: {
            all: {
              diceColor: "not-a-hex",
              labelColor: "#ffffff",
              pattern: "solid",
              finish: "matte",
            },
          },
        }),
      }),
    );
    expect(res.status).toBe(400);
    expect(mocks.saveUserDiceStyle).not.toHaveBeenCalled();
  });

  it("PUT validates, normalizes, and saves custom dice style with per-die overrides", async () => {
    mocks.getSessionUser.mockResolvedValue({
      id: "user-1",
      name: "Alice",
      email: "alice@example.com",
    });
    mocks.saveUserDiceStyle.mockResolvedValue(SAMPLE_STYLE);

    const res = await PUT(
      new Request("http://localhost/api/user/dice-style", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ style: SAMPLE_STYLE }),
      }),
    );
    expect(res.status).toBe(200);
    expect(mocks.saveUserDiceStyle).toHaveBeenCalledWith("user-1", SAMPLE_STYLE);
    await expect(res.json()).resolves.toEqual({ style: SAMPLE_STYLE });
  });

  it("PUT with style: null restores default table palette", async () => {
    mocks.getSessionUser.mockResolvedValue({
      id: "user-1",
      name: "Alice",
      email: "alice@example.com",
    });
    mocks.saveUserDiceStyle.mockResolvedValue(null);

    const res = await PUT(
      new Request("http://localhost/api/user/dice-style", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ style: null }),
      }),
    );
    expect(res.status).toBe(200);
    expect(mocks.saveUserDiceStyle).toHaveBeenCalledWith("user-1", null);
    await expect(res.json()).resolves.toEqual({ style: null });
  });
});
