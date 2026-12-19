import { expect, it } from "vitest";
import { zipSync } from "fflate";
import { analyze } from "../../src/analysis/index.js";
import { hash } from "../../src/domain/fs.js";
import { header } from "../../src/artifacts/inspect.js";
import type { Asset } from "../../src/domain/types.js";
function file(
  path: string,
  body: string | Uint8Array,
  role: Asset["role"] = "reference",
) {
  const bytes = Buffer.from(body);
  return { path, role, bytes, hash: hash(bytes) };
}
const requirements = file("goal.md", "Observe the home screen", "requirements");
it("records only package declarations and redacted static UI evidence", async () => {
  const apk = zipSync({
    "AndroidManifest.xml": Buffer.from("private-contents"),
    "classes.dex": Buffer.from("hidden-code"),
  });
  const { evidence } = await analyze([
    requirements,
    file("app.apk", apk),
    file("index.html", '<a href="/go?id=secret">hello</a>'),
    file("theme.css", ".content { color: blue }"),
    file(
      "app.js.map",
      JSON.stringify({
        version: 3,
        sources: ["original.ts"],
        sourcesContent: ["hidden source"],
      }),
    ),
    file("main.js", 'const ipc=require("electron"); ipc.on("navigate", go);'),
    file("App.kt", "class Home"),
  ]);
  const result = evidence.facts.map((f) => f.observation).join(" ");
  for (const key of [
    "AndroidManifest.xml",
    "classes.dex",
    "/go",
    ".content",
    "original.ts",
    "electron",
    "navigate",
    "class Home",
  ])
    expect(result).toContain(key);
  expect(result).not.toMatch(
    /private-contents|hidden-code|hidden source|secret/,
  );
});
it("keeps headers bounded and distinguishes unknown files", async () => {
  expect(header(Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]))[0]).toContain(
    "WebAssembly",
  );
  const gguf = Buffer.alloc(24);
  gguf.write("GGUF");
  gguf.writeUInt32LE(3, 4);
  gguf.writeBigUInt64LE(7n, 8);
  expect(header(gguf)[1]).toContain("7 tensors");
  const malformed = Buffer.alloc(64);
  malformed.write("MZ");
  malformed.writeUInt32LE(50000, 60);
  expect(() => header(malformed)).toThrow();
  const { evidence } = await analyze([
    requirements,
    file("mystery.bin", Buffer.from([255, 0, 255])),
  ]);
  expect(evidence.unknowns).toHaveLength(1);
  await expect(
    analyze([file("bad.apk", "bad", "requirements")]),
  ).rejects.toThrow();
});
it("reports architecture and managed indicators without executing a PE", () => {
  const pe = Buffer.alloc(360);
  pe.write("MZ");
  pe.writeUInt32LE(64, 60);
  pe.write("PE", 64);
  pe.writeUInt16LE(34404, 68);
  pe.writeUInt16LE(240, 84);
  pe.writeUInt16LE(523, 88);
  pe.writeUInt32LE(16, 196);
  pe.writeUInt32LE(1, 312);
  pe.writeUInt32LE(72, 316);
  expect(header(pe).join(" ")).toMatch(/x64.*CLR directory present/);
});
