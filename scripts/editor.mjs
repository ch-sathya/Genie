import { build } from "esbuild";
const shared = {
  bundle: true,
  minify: true,
  legalComments: "inline",
  target: "es2022",
};
await build({
  ...shared,
  entryPoints: ["studio/editor.tsx"],
  jsx: "automatic",
  outfile: "dist/editor.js",
});
await build({
  ...shared,
  entryPoints: ["src/studio/portable.ts"],
  platform: "node",
  format: "esm",
  outfile: "dist/start.mjs",
});
