import { it, expect } from "vitest";
import { buildGame, Game, example } from "../../src/games/index.js";
import { Request } from "../../src/wishes/types.js";
import { approveWish } from "../../src/wishes/approval.js";

it("builds reproducible connected maze levels with distinct collectibles", () => {
  for (const size of ["small", "medium", "large"] as const)
    for (const seed of [1, 31, 527, 999999]) {
      const spec = { ...example, size, seed, gems: 9 };
      const { html, level } = buildGame(spec);
      expect(buildGame(spec).html).toBe(html);
      expect(new Set(level.gems).size).toBe(9);
      expect(level.gems).not.toContain(level.start);
      expect(level.gems).not.toContain(level.exit);
      expect(level.open.length).toBe(2 * ((level.n - 1) / 2) ** 2 - 1);
      expect(html).not.toContain("__LEVEL__");
    }
});
it("rejects script injection, out of range options and mixed approvals", () => {
  for (const bad of [
    { title: "</script>" },
    { seed: 0 },
    { seed: -1 },
    { theme: "custom" },
    { gems: 99 },
    { script: "alert()" },
  ])
    expect(Game.safeParse({ ...example, ...bad }).success).toBe(false);
  const data = Request.parse({ text: "Maze", game: example, approved: true });
  expect(() =>
    approveWish(data, [{ name: "file.js", bytes: Buffer.from("x") }]),
  ).toThrow(/without attachments/);
});
