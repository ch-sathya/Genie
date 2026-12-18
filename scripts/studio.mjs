import { build } from "esbuild";
import "./editor.mjs";
await build({
  bundle: true,
  minify: true,
  jsx: "automatic",
  entryPoints: ["studio/studio.tsx"],
  outfile: "dist/studio.js",
});
