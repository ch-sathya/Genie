// Imported before workspace modules in tests that create Studio wishes.
import { afterAll } from "vitest";
import { cpSync, mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";

const original = process.cwd();
mkdirSync(".cache", { recursive: true });
const workspace = mkdtempSync(join(original, ".cache", "wish-tests-"));
for (const input of ["genie.config.json", "examples", "dist"])
  cpSync(input, join(workspace, input), { recursive: true });
process.chdir(workspace);
afterAll(() => process.chdir(original));
