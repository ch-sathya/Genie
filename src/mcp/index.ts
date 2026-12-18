import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { contracts, type Command } from "../contracts/index.js";
import { dispatch } from "../commands/index.js";
import { message } from "../orchestration/index.js";
export function server(signal: AbortSignal, builderRun?: string) {
  const mcp = new McpServer({ name: "genie", version: "2.0.0" });
  for (const name of Object.keys(contracts) as Command[]) {
    if (
      builderRun &&
      !["task", "submit", "review", "status", "report"].includes(name)
    )
      continue;
    const { description, input, output } = contracts[name];
    mcp.registerTool(
      "genie_" + name,
      { description, inputSchema: input, outputSchema: output },
      async (args: unknown, ctx: { mcpReq: { signal: AbortSignal } }) => {
        try {
          if (builderRun && (args as { run?: string }).run !== builderRun)
            throw Error("Run is outside this server's scope");
          const background =
            name === "run" ||
            name === "resume" ||
            name === "wish" ||
            name === "skills_create";
          const result = await dispatch(
            name,
            args,
            background ? signal : AbortSignal.any([signal, ctx.mcpReq.signal]),
            background,
          );
          return {
            structuredContent: result,
            content: [{ type: "text" as const, text: JSON.stringify(result) }],
          };
        } catch (e) {
          return {
            isError: true,
            content: [{ type: "text" as const, text: message(e) }],
          };
        }
      },
    );
  }
  return mcp;
}
export async function serve(control: AbortController, builderRun?: string) {
  const mcp = server(control.signal, builderRun);
  process.stdin.once("end", () => control.abort());
  control.signal.addEventListener(
    "abort",
    () => {
      void mcp.close();
    },
    { once: true },
  );
  await mcp.connect(new StdioServerTransport());
}
