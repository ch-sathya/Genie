import { generate } from "./maze.js";
import { z } from "zod";
import { ensure, home, safe, readBounded } from "../domain/fs.js";

export const Game = z.strictObject({
  title: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[\p{L}\p{N} .!_-]+$/u),
  theme: z.enum(["aurora", "sunset", "lagoon"]),
  size: z.enum(["small", "medium", "large"]),
  seed: z.int().min(1).max(999999),
  gems: z.int().min(1).max(9),
});
export type Game = z.infer<typeof Game>;
export const example: Game = {
  title: "Orbit Maze",
  theme: "aurora",
  size: "small",
  seed: 42,
  gems: 3,
};

export function buildGame(input: Game) {
  const game = Game.parse(input);
  const level = generate(game);
  const { start, exit, gems, n } = level,
    open = new Set(level.open),
    directions = [1, -1, n, -n];
  const reachable = new Set([start]);
  for (const pos of reachable)
    for (const d of directions) if (open.has(pos + d)) reachable.add(pos + d);
  ensure(
    reachable.has(exit) &&
      gems.every((g) => reachable.has(g)) &&
      reachable.size === open.size,
    "Unreachable maze cell",
  );
  const template = readBounded(
    safe(home, "templates/game/maze.html"),
  ).toString();
  ensure(template.split("__LEVEL__").length === 2, "Invalid game template");
  const html = template.replace(
    "__LEVEL__",
    JSON.stringify(level).replaceAll("<", "\\u003c"),
  );
  return { html, level };
}
