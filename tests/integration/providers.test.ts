import { it, expect, afterEach, vi } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import { endpoint, endpointModel } from "../../src/inference/endpoint.js";
import { settings } from "../../src/authorization/index.js";
import { chat } from "../../src/inference/chat.js";
import { z } from "zod";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it.each(["openai", "anthropic", "ollama"])(
  "routes chat through %s without GGUF or Docker",
  async (provider) => {
    let received: Record<string, unknown> = {},
      credential: string | undefined;
    const server = createServer(async (req, res) => {
      let body = "";
      for await (const chunk of req) body += chunk;
      received = JSON.parse(body);
      credential = String(
        provider === "anthropic"
          ? req.headers["x-api-key"]
          : req.headers.authorization,
      );
      const content = JSON.stringify({ answer: "Hello" });
      res.end(
        JSON.stringify(
          provider === "ollama"
            ? { message: { content }, prompt_eval_count: 12, eval_count: 5 }
            : provider === "anthropic"
              ? {
                  content: [{ type: "text", text: content }],
                  usage: { input_tokens: 12, output_tokens: 5 },
                }
              : {
                  choices: [{ message: { content } }],
                  usage: { total_tokens: 17 },
                },
        ),
      );
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw Error("No test port");
      vi.stubEnv("GENIE_PROVIDER", provider)
        .stubEnv("GENIE_MODEL", "fixture")
        .stubEnv("GENIE_API_KEY", "test-only")
        .stubEnv(
          "GENIE_ENDPOINT",
          "http://127.0.0.1:" + address.port + "/test",
        );
      expect(JSON.stringify(settings())).not.toContain("test-only");
      const reply = await chat({ text: "Hello" }, AbortSignal.timeout(5000));
      expect(reply).toMatchObject({ answer: "Hello", tokens: 17 });
      expect(received).toMatchObject({
        model: "fixture",
        messages: expect.any(Array),
      });
      expect(JSON.stringify(received)).not.toContain("test-only");
      expect(credential).toBe(
        provider === "anthropic" ? "test-only" : "Bearer test-only",
      );
    } finally {
      server.close();
      server.closeAllConnections();
    }
  },
);
it("defaults to offline and refuses unsafe destinations", () => {
  expect(endpoint({})).toBeUndefined();
  for (const url of [
    "http://example.org",
    "https://name:key@example.org",
    "https://example.org/?token=secret",
    "file:///model",
  ]) {
    expect(() =>
      endpoint({
        GENIE_PROVIDER: "openai",
        GENIE_MODEL: "demo",
        GENIE_ENDPOINT: url,
      }),
    ).toThrow();
  }
});
it("rejects invalid output and HTTP failures without forwarding response details", async () => {
  const target = endpoint({ GENIE_PROVIDER: "ollama", GENIE_MODEL: "demo" })!;
  const state = { tokens: 0 },
    checkpoint = vi.fn(),
    control = new AbortController();
  const model = endpointModel(
    target,
    settings().budgets,
    state,
    control.signal,
    checkpoint,
  );
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response("secret", { status: 401 }))
    .mockResolvedValueOnce(
      Response.json({ message: { content: '{"answer":42}' } }),
    );
  vi.stubGlobal("fetch", fetch);
  const ask = () => model.ask("hello", {}, z.object({ answer: z.string() }));
  await expect(ask()).rejects.toThrow("HTTP 401");
  await expect(ask()).rejects.toThrow("invalid structured output");
  expect(fetch.mock.calls[0]![1]).toMatchObject({ redirect: "error" });
  expect(state.tokens).toBeGreaterThan(0);
  control.abort();
  await expect(ask()).rejects.toMatchObject({ name: "AbortError" });
  expect(fetch).toHaveBeenCalledTimes(2);
});
