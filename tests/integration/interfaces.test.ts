import "../isolated.js";
import { studio } from "../../src/studio/server.js";
import { it, expect } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { execFileSync } from "node:child_process";
import { contracts } from "../../src/contracts/index.js";
import { approveWish } from "../../src/wishes/approval.js";
import { authorize } from "../../src/authorization/index.js";
const manifest = "examples/manifest.json";
it("negotiates MCP over stdio and reads CLI evidence using matching contracts", async () => {
  authorize(manifest);
  const cli = "dist/cli/index.js";
  const s = JSON.parse(
    execFileSync(
      process.execPath,
      [cli, "analyze", "--manifest", manifest, "--json"],
      { encoding: "utf8" },
    ),
  );
  const client = new Client({ name: "genie-tests", version: "1.0.0" });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [cli, "mcp"],
      }),
    );
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toContain("genie_investigate");
    const guided = await client.getPrompt({ name: "genie_investigate" });
    expect(guided.messages[0]?.role).toBe("user");
    const comparison = await client.callTool({
      name: "genie_compare_runs",
      arguments: { baseline: s.id, run: s.id },
    });
    expect(comparison.structuredContent).toMatchObject({
      added: 0,
      removed: 0,
    });
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      Object.keys(contracts)
        .map((k) => "genie_" + k)
        .sort(),
    );
    expect(tools.every((t) => t.inputSchema && t.outputSchema)).toBe(true);
    const r = await client.callTool({
      name: "genie_get_evidence",
      arguments: { run: s.id, limit: 1 },
    });
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent).toMatchObject({ total: 3 });
    expect(r.content).toEqual([
      { type: "text", text: JSON.stringify(r.structuredContent) },
    ]);
    const found = await client.callTool({
      name: "genie_search_evidence",
      arguments: { run: s.id, query: "task", limit: 1 },
    });
    expect(found.isError).toBeFalsy();
    expect(found.structuredContent).toMatchObject({
      facts: [{ method: "requirements" }],
    });
    for (const name of [
      "next_steps",
      "investigation_summary",
      "get_relationships",
    ]) {
      const result = await client.callTool({
        name: "genie_" + name,
        arguments: { run: s.id },
      });
      expect(result.isError).toBeFalsy();
    }
    const wish = approveWish({
      text: "Make an original poster",
      approved: true,
    });
    const inspected = await client.callTool({
      name: "genie_wish_status",
      arguments: { run: wish.id },
    });
    expect(inspected.structuredContent).toMatchObject({
      id: wish.id,
      status: "ready",
      mode: "graphic",
    });
    const catalog = await client.callTool({
      name: "genie_skills_list",
      arguments: {},
    });
    expect(catalog.structuredContent).toMatchObject({
      skills: expect.arrayContaining([
        expect.objectContaining({ name: "editor" }),
        expect.objectContaining({ name: "scene" }),
      ]),
    });
    const unauthorized = await client.callTool({
      name: "genie_wish",
      arguments: { text: "New request", approved: true },
    });
    expect(unauthorized.isError).toBe(true);
    const bad = await client.callTool({
      name: "genie_validate_authorization",
      arguments: { manifest: "unknown.json" },
    });
    expect(bad.isError).toBe(true);
  } finally {
    await client.close();
  }
}, 30000);

it("gates Studio investigation snapshots and reopens approved runs", async () => {
  authorize(manifest);
  const stop = new AbortController();
  try {
    const link = new URL(await studio(0, stop.signal)),
      origin = link.origin;
    expect((await fetch(origin + "/runs")).status).toBe(401);
    const login = await fetch(origin + "/login", {
      method: "POST",
      headers: {
        Origin: origin,
        "X-Genie": "1",
        Authorization: "Bearer " + link.hash.slice(1),
      },
    });
    const cookie = login.headers.get("set-cookie")!.split(";")[0]!;
    async function post(path: string, data: unknown) {
      const r = await fetch(origin + path, {
        method: "POST",
        headers: {
          Origin: origin,
          "X-Genie": "1",
          Cookie: cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });
      expect(r.status).toBe(200);
      return r.json();
    }
    const { id } = (await post("/investigate", {
      command: "analyze",
      args: { manifest },
    })) as { id: string };
    expect(await post("/snapshot", id)).toMatchObject({
      run: id,
      summary: { factCount: 3, stage: "analyzed" },
    });
    expect(
      await post("/investigate", {
        command: "search_evidence",
        args: { run: id, query: "task" },
      }),
    ).toMatchObject({ facts: expect.any(Array) });
  } finally {
    stop.abort();
  }
}, 30000);
