import { describe, expect, test } from "vitest";
import { visibleLog } from "./CombatLog";
import type { CombatEvent } from "@/lib/rules/types";

describe("visibleLog", () => {
  test("keeps the latest 200 lines", () => {
    const log: CombatEvent[] = Array.from({ length: 230 }, (_, index) => ({
      type: "move",
      message: `linha ${index}`,
    }));
    const shown = visibleLog(log);
    expect(shown).toHaveLength(200);
    expect(shown[0]?.message).toBe("linha 30");
    expect(shown.at(-1)?.message).toBe("linha 229");
  });
});
