import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { safe, local, save, privateFile, hash } from "../../src/domain/fs.js";
import {
  authorize,
  approved,
  settings,
} from "../../src/authorization/index.js";
import { boundary, cleanTerms } from "../../src/branding/index.js";
import { validateChanges } from "../../src/generation/index.js";
import { inventory } from "../../src/security/index.js";
import { isolation } from "../../src/sandbox/index.js";
import { Config } from "../../src/domain/types.js";
it("rejects traversal, symlinks, missing approvals and changed bytes", () => {
  const dir = "test-" + randomUUID(),
    m = dir + "/manifest.json",
    path = dir + "/req.md";
  mkdirSync(local(dir));
  try {
    expect(() => safe(dir, "../file")).toThrow();
    if (process.platform === "win32") {
      mkdirSync(local(dir + "/target"));
      symlinkSync(local(dir + "/target"), local(dir + "/link"), "junction");
    } else symlinkSync("../package.json", local(dir + "/link"));
    expect(() => local(dir + "/link")).toThrow();
    writeFileSync(local(path), "Make a library");
    save(local(m), {
      basis: "owned",
      purpose: "local-clean-room",
      permission: "test fixture",
      inputs: [{ path, role: "requirements" }],
    });
    expect(() => approved(m)).toThrow(/approval/);
    const { approval } = authorize(m);
    expect(approved(m).digest).toBe(approval);
    writeFileSync(local(path), "Changed");
    expect(() => approved(m)).toThrow(/changed/);
  } finally {
    rmSync(local(dir), { recursive: true });
    rmSync(privateFile("approvals/" + hash(m) + ".json"), { force: true });
  }
});
it("blocks restricted branding, copied phrases, and embedded assets", () => {
  const phrase =
    "These are twelve separate words from some illustrative example from our original vendor";
  const check = boundary(
    [{ path: "t", bytes: Buffer.from(phrase), hash: "id", role: "reference" }],
    ["Other Co"],
  );
  expect(() => check(phrase)).toThrow(/overlap/);
  expect(() => check("Other-Co")).toThrow(/brand/);
  expect(() => check("data:image/png")).toThrow();
  expect(cleanTerms("AC+ME app", ["AC+ME"])).toBe("product app");
});
it("allows only sources and rejects policy changes", () => {
  const c = settings();
  const source = { "web/src/App.tsx": "x", "backend/app/main.py": "x" };
  for (const path of [
    "../escape",
    "backend/check.py",
    "web/package.json",
    "web/src/../foo.tsx",
    ".github/workflows/run.yml",
  ])
    expect(() => validateChanges(c, { ...source, [path]: "x" })).toThrow();
  expect(() =>
    Config.parse({ ...c, security: { ...c.security, failClosed: false } }),
  ).toThrow();
  expect(() =>
    inventory({
      "x/package-lock.json": JSON.stringify({
        packages: {
          "node_modules/a": {
            integrity: "sha512-test",
            resolved: "https://registry.npmjs.org/a",
            license: "UNKNOWN",
          },
        },
      }),
    }),
  ).toThrow(/license/);
});
it("restricts container capabilities and excludes network and host environment", () => {
  const args = isolation("test");
  expect(args).toEqual(
    expect.arrayContaining([
      "--read-only",
      "--network=none",
      "--user=1000:1000",
      "--cap-drop=ALL",
      "--pull=never",
      "--security-opt=no-new-privileges",
    ]),
  );
  expect(args.join(" ")).not.toContain("docker.sock");
});

it("does not accept remote inference or an unbounded budget", () => {
  const c = settings();
  expect(
    Config.safeParse({ ...c, inference: { ...c.inference, network: true } })
      .success,
  ).toBe(false);
  expect(
    Config.safeParse({ ...c, budgets: { ...c.budgets, maxRuntimeSeconds: 0 } })
      .success,
  ).toBe(false);
});

it("authorizes only the literal prompt text and never follows mentioned paths", async () => {
  const { approveRequest } = await import("../../src/authorization/request.js");
  const { dirname } = await import("node:path");
  const text = "Show a list including ./private.txt";
  const m = approveRequest(text);
  try {
    const inputs = approved(m).assets;
    expect(inputs).toHaveLength(1);
    expect(inputs[0]!.bytes.toString()).toBe(text);
    expect(inputs[0]!.role).toBe("requirements");
  } finally {
    rmSync(dirname(local(m)), { recursive: true });
    rmSync(privateFile("approvals/" + hash(m) + ".json"));
  }
});
