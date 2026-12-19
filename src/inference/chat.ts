import { z } from "zod";
import { configuredModel } from "./index.js";
import { settings } from "../authorization/index.js";
export const conversation = z.strictObject({
  text: z.string().trim().min(1).max(6000),
  history: z
    .array(
      z.strictObject({
        question: z.string().max(6000),
        answer: z.string().max(6000),
      }),
    )
    .max(4)
    .default([]),
  plan: z.boolean().default(false),
});
export async function chat(input: unknown, signal: AbortSignal) {
  const { plan, ...data } = conversation.parse(input);
  const state = { tokens: 0 },
    start = performance.now();
  const model = configuredModel(settings(), state, signal, () => {});
  const line = z.string().min(1).max(400);
  const response = plan
    ? await model
        .ask(
          "You are a software architect. Translate the feature request into concrete implementation tasks. Include one observable test for each step. Never execute actions.",
          data,
          z.strictObject({
            steps: z
              .array(z.strictObject({ task: line, test: line }))
              .min(1)
              .max(5),
          }),
        )
        .then((r) => ({
          answer: r.steps
            .map((s, i) => i + 1 + ". " + s.task + "\nTest: " + s.test)
            .join("\n\n"),
        }))
    : await model.ask(
        "Answer the user's latest text concisely. Do not claim to have executed actions.",
        data,
        z.strictObject({ answer: z.string().min(1).max(6000) }),
      );
  return {
    ...response,
    tokens: state.tokens,
    elapsedMs: Math.round(performance.now() - start),
    peakMiB: Math.round(process.resourceUsage().maxRSS / 1024),
  };
}
