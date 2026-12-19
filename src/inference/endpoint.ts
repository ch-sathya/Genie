import { z } from "zod";
import { ensure } from "../domain/fs.js";
import type { Model, Settings } from "../domain/types.js";

const protocols = z.enum(["openai", "anthropic", "ollama"]);
const defaults = {
  openai: "https://api.openai.com/v1/chat/completions",
  anthropic: "https://api.anthropic.com/v1/messages",
  ollama: "http://127.0.0.1:11434/api/chat",
};
// Only process-level configuration can opt into sending data to another service.
export function endpoint(env: NodeJS.ProcessEnv = process.env) {
  if (!env.GENIE_PROVIDER || env.GENIE_PROVIDER === "gguf") return;
  const provider = protocols.parse(env.GENIE_PROVIDER);
  const model = env.GENIE_MODEL?.trim();
  ensure(
    model && model.length <= 200,
    "Set GENIE_MODEL to the served model ID",
  );
  const url = URL.parse(env.GENIE_ENDPOINT ?? defaults[provider]);
  ensure(
    url && !url.username && !url.password && !url.search && !url.hash,
    "Use an endpoint URL without credentials, query or fragment",
  );
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  ensure(
    url.protocol === "https:" || (loopback && url.protocol === "http:"),
    "HTTP inference requires a loopback host. Use HTTPS for remote endpoints.",
  );
  const contextSize = z.coerce
    .number()
    .int()
    .min(1024)
    .max(2000000)
    .parse(env.GENIE_CONTEXT ?? 32768);
  return { provider, model, url: url.href, loopback, contextSize };
}
type Target = NonNullable<ReturnType<typeof endpoint>>;
export function checkCredentials(target: Target) {
  ensure(
    target.loopback || process.env.GENIE_API_KEY?.trim(),
    "Set GENIE_API_KEY for the selected remote endpoint",
  );
}
async function readReply(response: Response) {
  if (!response.ok) {
    await response.body?.cancel();
    throw Error(
      "Model endpoint HTTP " +
        response.status +
        ". Check URL, credentials, model and quota.",
    );
  }
  ensure(response.body, "Model endpoint returned no body");
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      ensure(total <= 1024 * 1024, "Model response exceeds 1 MiB");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
export function endpointModel(
  target: Target,
  budgets: Settings["budgets"],
  state: { tokens: number },
  outer: AbortSignal,
  checkpoint: () => void,
): Model {
  const { provider, model, url, contextSize } = target;
  return {
    compact: contextSize <= 4096,
    async ask<T>(system: string, data: unknown, schema: z.ZodType<T>) {
      const signal = AbortSignal.any([
        outer,
        AbortSignal.timeout(budgets.commandSeconds * 1000),
      ]);
      signal.throwIfAborted();
      checkCredentials(target);
      const json = z.toJSONSchema(schema, { target: "draft-7" });
      const prompt = JSON.stringify(data);
      const instruction =
        system +
        "\nReturn only JSON matching this schema:\n" +
        JSON.stringify(json);
      const estimate = Buffer.byteLength(instruction + prompt) + 128;
      const max = Math.min(
        8192,
        contextSize - estimate,
        budgets.maxTokens - state.tokens - estimate,
      );
      ensure(
        max >= 64,
        "Token or context limit. Reduce the request or adjust GENIE_CONTEXT.",
      );
      const headers: Record<string, string> = {
        "content-type": "application/json",
      };
      const key = process.env.GENIE_API_KEY?.trim();
      const user = { role: "user", content: prompt };
      const messages = [{ role: "system", content: instruction }, user];
      let body: unknown;
      if (provider === "anthropic") {
        headers["anthropic-version"] = "2023-06-01";
        if (key) headers["x-api-key"] = key;
        body = {
          model,
          system: instruction,
          messages: [user],
          max_tokens: max,
        };
      } else {
        if (key) headers.authorization = "Bearer " + key;
        body =
          provider === "ollama"
            ? {
                model,
                messages,
                stream: false,
                format: json,
                options: { num_predict: max, num_ctx: contextSize },
              }
            : {
                model,
                messages,
                ...(new URL(url).hostname === "api.openai.com"
                  ? { max_completion_tokens: max }
                  : { max_tokens: max }),
              };
      }
      state.tokens += estimate + max;
      checkpoint();
      let raw;
      try {
        const response = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal,
          redirect: "error",
        });
        raw = await readReply(response);
      } catch (e) {
        signal.throwIfAborted();
        if (e instanceof Error && /^Model (endpoint|response)/.test(e.message))
          throw e;
        throw Error(
          "Unable to read model endpoint. Check the protocol and full endpoint URL.",
        );
      }
      const usage = raw?.usage;
      const total =
        provider === "ollama"
          ? raw?.prompt_eval_count + raw?.eval_count
          : provider === "anthropic"
            ? usage?.input_tokens + usage?.output_tokens
            : usage?.total_tokens;
      if (Number.isSafeInteger(total) && total > 0) {
        state.tokens += total - estimate - max;
        checkpoint();
      }
      ensure(state.tokens <= budgets.maxTokens, "Token budget exceeded");
      const content =
        provider === "anthropic"
          ? raw?.content?.find?.(
              (part: { type: string }) => part?.type === "text",
            )?.text
          : provider === "ollama"
            ? raw?.message?.content
            : raw?.choices?.[0]?.message?.content;
      ensure(
        typeof content === "string",
        "Missing model response text. Check the provider protocol.",
      );
      try {
        return schema.parse(
          JSON.parse(
            content.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1"),
          ),
        );
      } catch {
        throw Error(
          "The model returned invalid structured output. Check model capability and context size.",
        );
      }
    },
  };
}
