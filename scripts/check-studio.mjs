import { mkdirSync, mkdtempSync, copyFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
mkdirSync(".cache", { recursive: true });
const workspace = mkdtempSync(".cache/studio-test-");
copyFileSync("genie.config.json", workspace + "/genie.config.json");
console.log("Isolated test workspace:", workspace);
const result = spawnSync(
  process.execPath,
  [resolve("scripts/test-studio.mjs")],
  {
    cwd: workspace,
    stdio: "inherit",
    env: { ...process.env, GENIE_PROVIDER: "gguf", GENIE_API_KEY: "" },
  },
);
process.exitCode = result.status ?? 1;
