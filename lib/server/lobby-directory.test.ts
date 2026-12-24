import { describe, expect, test } from "vitest";
import { MAX_STAGE } from "@/lib/game/progression";
import { deriveRoomStatus, normalizeDirectoryRow } from "./lobby-directory";

describe("deriveRoomStatus", () => {
  test("classifies open and full waiting rooms by active count", () => {
    expect(
      deriveRoomStatus({ rawStatus: "open", activeCount: 2 }),
    ).toBe("open");
    expect(
      deriveRoomStatus({ rawStatus: "open", activeCount: 6 }),
    ).toBe("full");
  });

  test("marks running arena as Em andamento only while players are actually inside", () => {
    expect(
      deriveRoomStatus({
        rawStatus: "running",
        activeCount: 2,
        arenaExists: true,
        arenaMode: "multiplayer",
        arenaStatus: "active",
        stage: 3,
      }),
    ).toBe("running");
  });

  test("marks running arena with 0 active players as Pausada while wave/stage is resumable", () => {
    expect(
      deriveRoomStatus({
        rawStatus: "running",
        activeCount: 0,
        arenaExists: true,
        arenaMode: "multiplayer",
        arenaStatus: "active",
        stage: 3,
      }),
    ).toBe("paused");

    // Between waves (won stage 3 out of 8, ready to continue to stage 4)
    expect(
      deriveRoomStatus({
        rawStatus: "running",
        activeCount: 0,
        arenaExists: true,
        arenaMode: "multiplayer",
        arenaStatus: "party_won",
        stage: 3,
        settledStage: 3,
      }),
    ).toBe("paused");

    // Won final stage but reward not yet settled
    expect(
      deriveRoomStatus({
        rawStatus: "running",
        activeCount: 0,
        arenaExists: true,
        arenaMode: "multiplayer",
        arenaStatus: "party_won",
        stage: MAX_STAGE,
        settledStage: MAX_STAGE - 1,
      }),
    ).toBe("paused");
  });

  test("marks finished empty coop arena or missing arena as closed", () => {
    expect(
      deriveRoomStatus({
        rawStatus: "running",
        activeCount: 0,
        arenaExists: true,
        arenaMode: "multiplayer",
        arenaStatus: "party_lost",
        stage: 4,
      }),
    ).toBe("closed");

    expect(
      deriveRoomStatus({
        rawStatus: "running",
        activeCount: 0,
        arenaExists: true,
        arenaMode: "multiplayer",
        arenaStatus: "party_won",
        stage: MAX_STAGE,
        settledStage: MAX_STAGE,
      }),
    ).toBe("closed");

    expect(
      deriveRoomStatus({
        rawStatus: "running",
        activeCount: 0,
        arenaExists: false,
      }),
    ).toBe("closed");
  });

  test("keeps finished empty PvP arena resumable (paused) for rematch", () => {
    expect(
      deriveRoomStatus({
        rawStatus: "running",
        activeCount: 0,
        arenaExists: true,
        arenaMode: "pvp",
        arenaStatus: "party_won",
        stage: 1,
      }),
    ).toBe("paused");
  });
});

describe("normalizeDirectoryRow", () => {
  test("omits null optional fields for open protected rooms", () => {
    const dto = normalizeDirectoryRow({
      code: "LOCK",
      name: "Sentinelas",
      mode: "arena",
      difficulty: "standard",
      status: "open",
      occupancy: 1,
      onlineCount: 1,
      capacity: 6,
      partySize: null,
      protected: true,
      member: false,
      isHost: false,
      hostAlias: null,
      arenaMode: null,
      stage: null,
      maxStage: null,
      arenaStatus: null,
    });
    expect(dto.difficulty).toBe("adventurer");
    expect(Object.keys(dto).sort()).toEqual([
      "capacity",
      "code",
      "difficulty",
      "isHost",
      "member",
      "mode",
      "name",
      "occupancy",
      "onlineCount",
      "protected",
      "status",
    ]);
  });

  test("preserves stage, difficulty, party size, and host flags for paused arenas", () => {
    const dto = normalizeDirectoryRow({
      code: "AOPO",
      name: "Vem Cabare",
      mode: "arena",
      difficulty: "heroic",
      status: "paused",
      occupancy: 0,
      onlineCount: 0,
      capacity: 6,
      partySize: 3,
      protected: false,
      member: true,
      isHost: true,
      hostAlias: "Guardião AOPO",
      arenaMode: "multiplayer",
      stage: 4,
      maxStage: 8,
      arenaStatus: "active",
    });
    expect(dto).toEqual({
      code: "AOPO",
      name: "Vem Cabare",
      mode: "arena",
      difficulty: "heroic",
      status: "paused",
      occupancy: 0,
      onlineCount: 0,
      capacity: 6,
      partySize: 3,
      protected: false,
      member: true,
      isHost: true,
      hostAlias: "Guardião AOPO",
      arenaMode: "multiplayer",
      stage: 4,
      maxStage: 8,
      arenaStatus: "active",
    });
  });
});
