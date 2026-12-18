import { join } from "node:path";
import { atomic } from "../domain/fs.js";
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
    const preview = r.log.match(/^GENIE_PREVIEW ([a-zA-Z0-9+=/]+)$/m)?.[1];
    if (preview && r.code === 0 && files["web/check.mjs"]) {
      const image = Buffer.from(preview, "base64");
      if (image.length < 300000 && image.readUInt16BE(0) === 0xffd8)
        atomic(join(dir, "preview.jpg"), image);
    }
    checks.push({
      name: "build-types-lint-acceptance",
      passed: r.code === 0,
      detail:
        r.code === 0
          ? "All commands passed"
          : redact(
              stripVTControlCharacters(
                r.log.replace(/^GENIE_PREVIEW .*$/gm, "").slice(-3500),
              ),
            ) || "Build exited " + r.code,
    });
  }
  return checks;
}
