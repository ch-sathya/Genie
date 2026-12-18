import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { materialize } from "../dist/generation/index.js";
import { home, privateFile, safe } from "../dist/domain/fs.js";
import { readiness } from "../dist/sandbox/index.js";
import { scans } from "../dist/security/index.js";

await readiness();
const dir = privateFile("self-test/" + randomUUID());
const files = {};
for (const folder of [
  "src",
  "studio",
  "scripts",
  "docker",
  ".github/workflows",
  "templates",
]) {
  for (const name of readdirSync(join(home, folder), {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!name.isFile()) continue;
    const file = join(name.parentPath, name.name).slice(home.length);
    if (/node_modules|\.venv/.test(file)) continue;
    files[file] = readFileSync(safe(home, file), "utf8");
  }
}
for (const name of ["package-lock.json", "package.json"])
  files["engine/" + name] = readFileSync(safe(home, name), "utf8");
try {
  materialize(dir, files, []);
  const results = await scans(dir, files, AbortSignal.timeout(300000));
  console.log(JSON.stringify(results, null, 2));
  if (!results.every((x) => x.passed)) process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
