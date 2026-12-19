import { build } from "esbuild";
import "./editor.mjs";
import { copyFileSync } from "node:fs";
copyFileSync("studio/lamp.svg", "dist/lamp.svg");
await build({
  bundle: true,
  minify: true,
  jsx: "automatic",
  entryPoints: ["studio/studio.tsx"],
  outfile: "dist/studio.js",
});
