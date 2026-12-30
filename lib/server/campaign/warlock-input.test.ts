import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";
import { onlineInput } from "./input";

const parse = (type: "act" | "dcamp-act", action: unknown) => onlineInput.safeParse({
  key: randomUUID(), sessionId: randomUUID(), expectedRevision: 1,
  command: { type, action },
});
const actorId = "pc_owner", targetId = "npc_target";

describe.each(["act", "dcamp-act"] as const)("Story Coop warlock wire (%s)", type => {
  test.each([
    { type: "eldritch-blast", actorId, targetId },
    { type: "eldritch-blast", actorId, targetId, essenceId: "brimstone-blast", shapeId: "eldritch-spear" },
    { type: "eldritch-glaive", actorId, targetId, essenceId: "hellrime-blast", hellfire: true, defensive: true },
    { type: "eldritch-blast", actorId, targetId, essenceId: "frightful-blast" },
    { type: "eldritch-glaive", actorId, targetId, essenceId: "vitriolic-blast" },
    { type: "warlock-invocation", actorId, targetId: actorId, abilityId: "see-the-unseen" },
    { type: "warlock-invocation", actorId, targetId: actorId, abilityId: "fell-flight", defensive: true },
    { type: "fiendish-resilience", actorId },
  ])("accepts canonical player intent $type $essenceId $abilityId", action => {
    const result = parse(type, action);
    expect(result.success).toBe(true);
    if (result.success) {
      expect("command" in result.data).toBe(true);
      if ("command" in result.data) expect(result.data.command).toEqual({ type, action });
    }
  });

  test.each([
    { type: "eldritch-blast", actorId, targetId, essenceId: "invented-essence" },
    { type: "eldritch-glaive", actorId, targetId, shapeId: "eldritch-spear" },
    { type: "eldritch-blast", actorId, targetId, shapeId: "invented-shape" },
    { type: "eldritch-glaive", actorId, targetId, damage: 130 },
    { type: "eldritch-blast", actorId, targetId, hellfireConCost: 0 },
    { type: "eldritch-blast", actorId, targetId, rollResult: 20 },
    { type: "eldritch-glaive", actorId, targetId, dc: 1000 },
    { type: "eldritch-glaive", actorId, targetId, continuation: { penalties: [0, 0, 0] } },
    { type: "attack", actorId, targetId, essenceId: "brimstone-blast" },
    { type: "warlock-invocation", actorId, targetId: actorId, abilityId: "fell-flight", hellfire: true },
    { type: "hellfire-practice-enlarge", actorId, targetId },
    { type: "hellfire-infusion", actorId },
    { type: "toggle-hellfire-shield", actorId, armed: true },
    { type: "hellfire-shield-react", actorId },
  ])("rejects forged/pilot-only action $type", action => {
    expect(parse(type, action).success).toBe(false);
  });
});
