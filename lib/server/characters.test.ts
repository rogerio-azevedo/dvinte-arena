import { describe, expect, test } from "vitest";
import { ownsCharacter } from "./character-owner";

describe("ownsCharacter", () => {
  test("accepts the owner", () => {
    expect(ownsCharacter("user_a", "user_a")).toBe(true);
  });

  test("rejects another account", () => {
    expect(ownsCharacter("user_a", "user_b")).toBe(false);
  });
});
