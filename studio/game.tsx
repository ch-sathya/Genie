import { useState } from "react";
import { Gamepad2, Shuffle } from "lucide-react";
import { generate } from "../src/games/maze.js";
import type { Game } from "../src/games/index.js";

export function Builder({
  busy,
  build,
}: {
  busy: boolean;
  build: (game: Game) => void;
}) {
  const [game, set] = useState<Game>({
    title: "Orbit Maze",
    size: "small",
    theme: "aurora",
    gems: 3,
    seed: 42,
  });
  const level = generate(game),
    cells = new Set(level.open);
  const color = { aurora: "#c1a1ff", sunset: "#ff987e", lagoon: "#63e6cc" }[
    game.theme
  ];
  return (
    <div className="bench">
      <h1>Game builder</h1>
      <p>
        Create a maze, collect the diamonds and reach the gold portal. Play in
        Studio or download a single HTML file.
      </p>
      <form
        className="builder sheet"
        onSubmit={(e) => {
          e.preventDefault();
          build(game);
        }}
      >
        <div>
          <label>
            Game title
            <input
              required
              maxLength={32}
              value={game.title}
              onChange={(e) => set({ ...game, title: e.target.value })}
            />
          </label>
          <label>
            Palette
            <select
              value={game.theme}
              onChange={(e) =>
                set({ ...game, theme: e.target.value as Game["theme"] })
              }
            >
              <option value="aurora">Aurora</option>
              <option value="sunset">Sunset</option>
              <option value="lagoon">Lagoon</option>
            </select>
          </label>
          <label>
            Board size
            <select
              value={game.size}
              onChange={(e) =>
                set({ ...game, size: e.target.value as Game["size"] })
              }
            >
              <option value="small">Small / 11 x 11</option>
              <option value="medium">Medium / 15 x 15</option>
              <option value="large">Large / 19 x 19</option>
            </select>
          </label>
          <label>
            Diamonds ({game.gems})
            <input
              type="range"
              min="1"
              max="9"
              value={game.gems}
              onChange={(e) => set({ ...game, gems: Number(e.target.value) })}
            />
          </label>
          <label>
            Maze seed
            <input
              type="number"
              min="1"
              max="999999"
              required
              value={game.seed || ""}
              onChange={(e) =>
                set({
                  ...game,
                  seed: Math.min(
                    999999,
                    Math.max(0, Math.floor(Number(e.target.value))),
                  ),
                })
              }
            />
          </label>
        </div>
        <div className="preview">
          <svg
            viewBox={"0 0 " + level.n + " " + level.n}
            role="img"
            aria-label="Maze preview"
          >
            {Array.from({ length: level.n ** 2 }, (_, i) => (
              <g
                key={i}
                transform={
                  "translate(" +
                  (i % level.n) +
                  " " +
                  Math.floor(i / level.n) +
                  ")"
                }
              >
                {!cells.has(i) ? (
                  <rect
                    x=".05"
                    y=".05"
                    width=".9"
                    height=".9"
                    rx=".15"
                    fill={color}
                    opacity=".34"
                  />
                ) : level.gems.includes(i) ? (
                  <path fill={color} d="M.5 .15 L.85 .5 .5 .85 .15 .5 Z" />
                ) : i === level.start || i === level.exit ? (
                  <circle
                    cx=".5"
                    cy=".5"
                    r=".33"
                    fill={i === level.exit ? "#ffd66e" : "#fff"}
                  />
                ) : null}
              </g>
            ))}
          </svg>
          <button
            type="button"
            onClick={() =>
              set({ ...game, seed: 1 + Math.floor(Math.random() * 999999) })
            }
          >
            <Shuffle />
            Shuffle layout
          </button>
        </div>
        <button
          className="make"
          disabled={busy || !game.title.trim() || !game.seed}
        >
          <Gamepad2 />
          Build and play
        </button>
        <small>
          Builds locally from these settings. No model or Docker required.
        </small>
      </form>
    </div>
  );
}
