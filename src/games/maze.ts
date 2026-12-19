import type { Game } from "./index.js";
export function generate(game: Game) {
  const n = { small: 11, medium: 15, large: 19 }[game.size];
  let state = game.seed;
  function pick<T>(items: T[]) {
    state = (state * 16807) % 2147483647;
    return items[Math.floor((state / 2147483647) * items.length)]!;
  }
  const start = n + 1,
    exit = n * n - n - 2,
    open = new Set([start]),
    stack = [start];
  const directions = [1, -1, n, -n];
  while (stack.length) {
    const pos = stack.at(-1)!;
    const options = directions.filter((d) => {
      const to = pos + 2 * d;
      return (
        to > n &&
        to < n * (n - 1) &&
        Math.abs((to % n) - (pos % n)) <= 2 &&
        !open.has(to)
      );
    });
    if (!options.length) {
      stack.pop();
      continue;
    }
    const d = pick(options);
    open.add(pos + d);
    open.add(pos + 2 * d);
    stack.push(pos + 2 * d);
  }
  const gems: number[] = [];
  const candidates = [...open].filter((i) => i !== start && i !== exit);
  for (let i = 0; i < game.gems; i++) {
    const gem = pick(candidates);
    gems.push(gem);
    candidates.splice(candidates.indexOf(gem), 1);
  }
  return { ...game, n, start, exit, open: [...open], gems };
}
