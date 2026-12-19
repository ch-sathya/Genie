import { describe, it, expect } from "vitest";
import { analyzeLab, validateTarget, request } from "../../src/lab/index.js";
describe("Lab", () => {
  it("requires explicit consent and validates live targets", () => {
    expect(request.safeParse({ mode: "trace" }).success).toBe(false);
    expect(() =>
      validateTarget("android-live", "com.example.debug"),
    ).not.toThrow();
    expect(() => validateTarget("android-live", "com.test;echo")).toThrow();
    expect(() => validateTarget("dotnet-live", "-1")).toThrow();
    expect(() => validateTarget("dotnet-live", "123")).not.toThrow();
    expect(() => validateTarget("native", "123")).toThrow();
  });
  it("rejects invalid input before starting an external process", async () => {
    const req = { mode: "native", approved: true };
    await expect(
      analyzeLab(req, [], new AbortController().signal),
    ).rejects.toThrow();
    await expect(
      analyzeLab(
        req,
        [{ name: "a.txt", bytes: Buffer.from("sample") }],
        new AbortController().signal,
      ),
    ).rejects.toThrow();
    await expect(
      analyzeLab(
        { ...req, mode: "trace" },
        [{ name: "a.log", bytes: Buffer.alloc(16777217) }],
        new AbortController().signal,
      ),
    ).rejects.toThrow();
  });
  it("redacts local observations and assigns evidence IDs", async () => {
    const r = await analyzeLab(
      { mode: "trace", approved: true },
      [{ name: "sample.log", bytes: Buffer.from("alpha\npassword=abc\nbeta") }],
      new AbortController().signal,
    );
    expect(r.observations).toEqual([
      { id: "E1", text: "alpha" },
      { id: "E2", text: "[redacted]" },
      { id: "E3", text: "beta" },
    ]);
    expect(r.source).toHaveLength(64);
  });
});
