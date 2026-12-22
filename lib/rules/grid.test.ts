import { describe, expect, test } from "vitest";
import {
  chebyshevSquares,
  countPathDiagonals,
  coverBonus,
  distanceFeet,
  hasLineOfSight,
  isFlanking,
  findPath,
  linePath,
  pathCostFeet,
  reachablePaths,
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

describe("reachablePaths", () => {
  test("returns the same path findPath would choose for every open square", () => {
    const grid = { width: 8, height: 6 };
    const blocked = new Set(["3,2", "3,3", "4,1", "1,4"]);
    const start = { x: 1, y: 1 };
    const maxFeet = 20;
    const found = reachablePaths(start, grid, blocked, maxFeet);

    for (let y = 0; y < grid.height; y++) {
      for (let x = 0; x < grid.width; x++) {
        if (x === start.x && y === start.y) continue;
        const dest = { x, y };
        const expected = blocked.has(`${x},${y}`)
          ? null
          : findPath(start, dest, grid, blocked, maxFeet);
        expect(found.get(`${x},${y}`) ?? null).toEqual(expected);
      }
    }
  });

  test("does not include the starting square or squares beyond the movement budget", () => {
    const grid = { width: 6, height: 6 };
    const start = { x: 2, y: 2 };
    const found = reachablePaths(start, grid, new Set(), 5);
    expect(found.has("2,2")).toBe(false);
    expect(found.get("3,2")).toEqual([
      { x: 2, y: 2 },
      { x: 3, y: 2 },
    ]);
    expect(found.has("4,2")).toBe(false);
  });

  test("continues alternating 5/10 ft diagonal cost when startingDiagonals is odd", () => {
    const step = [
      { x: 2, y: 2 },
      { x: 3, y: 3 },
    ];
    expect(countPathDiagonals(step)).toBe(1);
    expect(pathCostFeet(step, 0)).toBe(5);
    expect(pathCostFeet(step, 1)).toBe(10);
    expect(pathCostFeet(step, 2)).toBe(5);

    const grid = { width: 6, height: 6 };
    const with5Left = reachablePaths({ x: 2, y: 2 }, grid, new Set(), 5, 1);
    expect(with5Left.has("3,2")).toBe(true);
    expect(with5Left.has("3,3")).toBe(false);
  });
});

describe("linePath", () => {
  test("keeps horizontal, vertical and exact diagonal lines", () => {
    expect(linePath({ x: 1, y: 1 }, { x: 4, y: 1 })).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 4, y: 1 },
    ]);
    expect(linePath({ x: 1, y: 1 }, { x: 1, y: 3 })).toEqual([
      { x: 1, y: 1 },
      { x: 1, y: 2 },
      { x: 1, y: 3 },
    ]);
    expect(linePath({ x: 1, y: 1 }, { x: 3, y: 3 })).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 },
    ]);
  });

  test("rejects a line that would bend", () => {
    expect(linePath({ x: 1, y: 1 }, { x: 3, y: 2 })).toBeNull();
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
