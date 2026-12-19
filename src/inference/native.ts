import { z } from "zod";
import type { Settings } from "../domain/types.js";
import { ensure, privateFile } from "../domain/fs.js";
import { acquire } from "../checkpoints/index.js";
import { mkdirSync } from "node:fs";
import type { GbnfJsonSchema } from "node-llama-cpp";

export async function nativeAsk<T>(
  c: Settings,
  file: string,
  state: { tokens: number },
  signal: AbortSignal,
  checkpoint: () => void,
  system: string,
  data: unknown,
  schema: z.ZodType<T>,
) {
  signal.throwIfAborted();
  mkdirSync(privateFile("inference"), { recursive: true });
  const release = acquire(privateFile("inference/native.lock"));
  try {
    const { getLlama, LlamaChatSession, LlamaLogLevel } =
      await import("node-llama-cpp");
    const threads = c.inference.threads ?? 2,
      contextSize = c.inference.contextSize ?? 4096;
    const runtime = await getLlama({
      gpu: false,
      build: "never",
      skipDownload: true,
      progressLogs: false,
      logLevel: LlamaLogLevel.error,
      maxThreads: threads,
    });
    try {
      signal.throwIfAborted();
      const model = await runtime.loadModel({
        modelPath: file,
        loadSignal: signal,
      });
      try {
        const json = z.toJSONSchema(schema, { target: "draft-7" });
        const prompt =
          JSON.stringify(data) +
          "\nReply only with JSON matching " +
          JSON.stringify(json);
        const estimate =
          model.tokenize(system).length + model.tokenize(prompt).length + 128;
        const maxTokens = Math.min(
          8192,
          contextSize - estimate,
          c.budgets.maxTokens - state.tokens - estimate,
        );
        ensure(
          maxTokens >= 64,
          "Token or context limit. Shorten your request or increase contextSize.",
        );
        const grammar =
          await runtime.createGrammarForJsonSchema<GbnfJsonSchema>(
            json as GbnfJsonSchema,
          );
        const ctx = await model.createContext({
          contextSize,
          threads,
          createSignal: signal,
        });
        const sequence = ctx.getSequence();
        const session = new LlamaChatSession({
          contextSequence: sequence,
          systemPrompt: system,
        });
        state.tokens += estimate + maxTokens;
        checkpoint();
        const answer = await session.prompt(prompt, {
          repeatPenalty: { lastTokens: 128, penalty: 1.12 },
          grammar,
          signal,
          temperature: 0,
          maxTokens,
        });
        const meter = sequence.tokenMeter;
        state.tokens +=
          meter.usedInputTokens + meter.usedOutputTokens - estimate - maxTokens;
        checkpoint();
        ensure(state.tokens <= c.budgets.maxTokens, "Token budget exceeded");
        let parsed: unknown;
        try {
          parsed = JSON.parse(answer);
        } catch {
          throw Error(
            "Incomplete JSON response. Try a shorter task or increase contextSize.",
          );
        }
        return schema.parse(parsed);
      } finally {
        await model.dispose();
      }
    } finally {
      await runtime.dispose();
    }
  } finally {
    release();
  }
}
