import { expect, it } from "vitest";
import { analyze } from "../../src/analysis/index.js";
import { hash } from "../../src/domain/fs.js";
import type { Asset } from "../../src/domain/types.js";
const a = (path: string, s: string, role: Asset["role"] = "reference") => ({
  path,
  hash: hash(s),
  bytes: Buffer.from(s),
  role,
});
const req = a("requirements.md", "Create a greeting service", "requirements");
it("retains provenance and distinguishes observations and inference", async () => {
  const assets = [
    req,
    a("demo.ts", "import { x } from 'catalog'; function init() { return x }"),
    a("demo.py", "import sys\ndef greet():\n    return 1\n"),
    a("api.yaml", "openapi: 3.1.0\npaths:\n  /hello:\n    post: {}"),
    a("catalog.png", "ignored"),
  ];
  const { evidence: e } = await analyze(assets);
  expect(e.id).toBe((await analyze(assets)).evidence.id);
  expect(e.inferred).toHaveLength(2);
  for (const edge of e.inferred)
    expect(e.facts.some((f) => edge.support.includes(f.id))).toBe(true);
  expect(e.facts.map((f) => f.observation)).toContain("POST /hello");
  expect(e.limitations.join(" ")).toContain("excluded");
});
it("reduces HAR, trace and JSON events to bounded facts", async () => {
  const har = {
    request: {
      method: "POST",
      url: "https://origin.invalid/login?api_key=hidden",
      headers: [{ Authorization: "secret" }],
    },
    response: { status: 403 },
  };
  const result = await analyze([
    req,
    a("example.har", JSON.stringify({ log: { entries: [har] } })),
    a(
      "record.trace",
      '{"type":"before","apiName":"page.click","params":{"text":"hidden"}}',
    ),
    a("demo.json", '[{"action":"submit"}]'),
  ]);
  const s = JSON.stringify(result.evidence);
  expect(s).toContain("POST /login 403");
  expect(s).toContain("page.click");
  expect(s).not.toMatch(/hidden|secret|origin.invalid/);
});
it("rejects malformed archives and empty requirements", async () => {
  await expect(analyze([req, a("bad.zip", "bad")])).rejects.toThrow();
  await expect(analyze([a("empty.md", " ", "requirements")])).rejects.toThrow();
});

it("reads a ZIP in memory and rejects traversal entries", async () => {
  const zip = (b: string) => ({
    ...a("source.zip", ""),
    bytes: Buffer.from(b, "base64"),
  });
  expect(
    (
      await analyze([
        req,
        zip(
          "UEsDBBQAAAAAAHo6kl1O5r6BIQAAACEAAAAKAAAAZXhhbXBsZS5weWltcG9ydCBzeXMKZGVmIGVudHJ5KCk6CiAgICBwYXNzClBLAQIUAxQAAAAAAHo6kl1O5r6BIQAAACEAAAAKAAAAAAAAAAAAAACAAQAAAABleGFtcGxlLnB5UEsFBgAAAAABAAEAOAAAAEkAAAAAAA==",
        ),
      ])
    ).evidence.inferred,
  ).toHaveLength(1);
  await expect(
    analyze([
      req,
      zip(
        "UEsDBBQAAAAAAHo6kl1O5r6BIQAAACEAAAAMAAAALi4vZXNjYXBlLnB5aW1wb3J0IHN5cwpkZWYgZW50cnkoKToKICAgIHBhc3MKUEsBAhQDFAAAAAAAejqSXU7mvoEhAAAAIQAAAAwAAAAAAAAAAAAAAIABAAAAAC4uL2VzY2FwZS5weVBLBQYAAAAAAQABADoAAABLAAAAAAA=",
      ),
    ]),
  ).rejects.toThrow();
});
