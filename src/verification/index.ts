import { stripVTControlCharacters } from "node:util";
import { redact } from "../analysis/index.js";
import type { Check, Files, Settings } from "../domain/types.js";
import { readiness } from "../sandbox/index.js";
import { scans } from "../security/index.js";
import { build } from "./build.js";
export async function verify(
  dir: string,
  files: Files,
  c: Settings,
  signal: AbortSignal,
) {
  const deadline = () =>
    AbortSignal.any([
      signal,
      AbortSignal.timeout(c.budgets.commandSeconds * 1000),
    ]);
  await readiness(deadline());
  const checks: Check[] = await scans(dir, files, deadline());
  if (checks.every((x) => x.passed)) {
    const r = await build(dir, c, deadline());
    checks.push({
      name: "build-types-lint-acceptance",
      passed: r.code === 0,
      detail:
        r.code === 0
          ? "All commands passed"
          : redact(stripVTControlCharacters(r.log.slice(-3500))) ||
            "Build exited " + r.code,
    });
  }
  return checks;
}
