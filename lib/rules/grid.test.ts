import { describe, expect, test } from "vitest";
import {
  chebyshevSquares,
  coverBonus,
  distanceFeet,
  hasLineOfSight,
  isFlanking,
  findPath,
  threatenedSquares,
} from "./grid";

describe("distanceFeet", () => {
  test("orthogonal 3 squares is 15 feet", () => {
    expect(distanceFeet({ x: 0, y: 0 }, { x: 3, y: 0 })).toBe(15);
  });

  test("first diagonal is 5 feet, second is 10", () => {
    expect(distanceFeet({ x: 0, y: 0 }, { x: 1, y: 1 })).toBe(5);
    expect(distanceFeet({ x: 0, y: 0 }, { x: 2, y: 2 })).toBe(15);
    expect(distanceFeet({ x: 0, y: 0 }, { x: 3, y: 3 })).toBe(20);
  });
});

describe("chebyshevSquares", () => {
  test("adjacent diagonal is 1 square", () => {
    expect(chebyshevSquares({ x: 2, y: 2 }, { x: 3, y: 3 })).toBe(1);
  });
});

describe("threatenedSquares", () => {
  test("medium creature with 5 ft reach threatens 8 neighbors", () => {
    const squares = threatenedSquares({ x: 5, y: 5 }, 5, {
      width: 20,
      height: 20,
    });
    expect(squares).toHaveLength(8);
  });
});

describe("hasLineOfSight", () => {
  test("wall blocks sight", () => {
    const walls = new Set(["2,0"]);
    expect(
      hasLineOfSight({ x: 0, y: 0 }, { x: 4, y: 0 }, walls, {
        width: 10,
        height: 10,
      }),
    ).toBe(false);
  });

  test("open field has sight", () => {
    expect(
      hasLineOfSight({ x: 0, y: 0 }, { x: 4, y: 0 }, new Set(), {
        width: 10,
        height: 10,
      }),
    ).toBe(true);
  });
});

describe("coverBonus", () => {
  test("soft cover from intervening ally is +4 AC", () => {
    const occupied = [{ x: 1, y: 0 }];
    expect(
      coverBonus({ x: 0, y: 0 }, { x: 2, y: 0 }, occupied, new Set()),
    ).toBe(4);
  });
});

describe("findPath", () => {
  test("does not end on an occupied square", () => {
    const path = findPath(
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { width: 5, height: 5 },
      new Set(["2,0"]),
      30,
    );
    expect(path).toBeNull();
  });
});

describe("isFlanking", () => {
  test("allies on opposite sides of a target flank", () => {
    expect(
      isFlanking({ x: 4, y: 5 }, { x: 6, y: 5 }, { x: 5, y: 5 }),
    ).toBe(true);
  });

  test("allies on the same side do not flank", () => {
    expect(
      isFlanking({ x: 4, y: 5 }, { x: 4, y: 6 }, { x: 5, y: 5 }),
    ).toBe(false);
  });
});
