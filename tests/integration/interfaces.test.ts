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
