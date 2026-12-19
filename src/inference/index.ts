import { endpointModel } from "./endpoint.js";
import { request } from "node:http";
import { randomUUID } from "node:crypto";
import {
  openSync,
  readSync,
  closeSync,
  chmodSync,
  mkdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { ensure, privateFile, local } from "../domain/fs.js";
import {
  images,
  mount,
  isolation,
  readiness,
  stop,
  docker,
} from "../sandbox/index.js";
import type { State, Model, Settings } from "../domain/types.js";

export function inspectWeights(c: Settings) {
  const file = local(c.inference.modelPath.replace(/^\.\//, ""));
  ensure(
    file.endsWith(".gguf") &&
      statSync(file, { throwIfNoEntry: false })?.isFile(),
    "Missing GGUF at " +
      c.inference.modelPath +
      ". Run npm run setup:local or supply a trusted local model.",
  );
  const fd = openSync(file, "r");
  try {
    const header = Buffer.alloc(24);
    ensure(
      readSync(fd, header) === 24 &&
        header.toString("ascii", 0, 4) === "GGUF" &&
        [2, 3].includes(header.readUInt32LE(4)) &&
        statSync(file).size > 24,
      "Invalid GGUF header. Check model download.",
    );
    return {
      file,
      info: {
        bytes: statSync(file).size,
        version: header.readUInt32LE(4),
        tensors: header.readBigUInt64LE(8).toString(),
        metadata: header.readBigUInt64LE(16).toString(),
      },
    };
  } finally {
    closeSync(fd);
  }
}
export function weights(c: Settings) {
  return inspectWeights(c).file;
}
function post(
  socketPath: string,
  body: string,
  signal: AbortSignal,
): Promise<unknown> {
  return new Promise((res, rej) => {
    const req = request(
      {
        socketPath,
        method: "POST",
        path: "/v1/chat/completions",
        headers: { "Content-Type": "application/json" },
        signal,
      },
      (r) => {
        let s = "";
        r.setEncoding("utf8");
        r.on("error", rej);
        r.on("data", (d) => {
          s += d;
          if (s.length > 512000)
            req.destroy(Error("Inference response too large"));
        });
        r.on("end", () => {
          if (r.statusCode === 503) return rej(Error("loading"));
          if (r.statusCode !== 200)
            return rej(Error("Model HTTP " + r.statusCode));
          try {
            res(JSON.parse(s));
          } catch {
            rej(Error("Invalid inference response"));
          }
        });
      },
    );
    req.on("error", rej);
    req.end(body);
  });
}
export function configuredModel(
  c: Settings,
  state: Pick<State, "tokens">,
  outer: AbortSignal,
  checkpoint: () => void,
): Model {
  if (c.endpoint)
    return endpointModel(c.endpoint, c.budgets, state, outer, checkpoint);
  return {
    compact:
      c.inference.runtime === "native" &&
      (c.inference.contextSize ?? 4096) <= 4096,
    async ask<T>(system: string, data: unknown, schema: z.ZodType<T>) {
      const signal = AbortSignal.any([
        outer,
        AbortSignal.timeout(c.budgets.commandSeconds * 1000),
      ]);
      if (c.inference.runtime === "native") {
        const { nativeAsk } = await import("./native.js");
        const ask = (file: string) =>
          nativeAsk(c, file, state, signal, checkpoint, system, data, schema);
        try {
          return await ask(weights(c));
        } catch (error) {
          if (
            signal.aborted ||
            c.inference.modelPath !== "./models/coder3.gguf" ||
            !/memory|allocat|load model|missing gguf|gguf header|load the model/i.test(
              String(error),
            )
          )
            throw error;
          console.warn("Local 3B unavailable. Retrying with 1.5B Instruct.");
          return ask(
            weights({
              ...c,
              inference: { ...c.inference, modelPath: "./models/model.gguf" },
            }),
          );
        }
      }
      const file = weights(c);
      await readiness(signal);
      const prompt = JSON.stringify(data);
      const jsonSchema = z.toJSONSchema(schema, { target: "draft-7" });
      const estimate =
        Buffer.byteLength(system + prompt + JSON.stringify(jsonSchema)) + 128;
      const max = Math.min(
        8192,
        c.budgets.maxTokens - state.tokens - estimate,
        32768 - estimate,
      );
      ensure(max >= 256, "Token or context limit. Reduce input size.");
      state.tokens += max + estimate;
      checkpoint();
      const name = "genie-" + randomUUID(),
        folder = privateFile("sockets/" + randomUUID());
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      chmodSync(folder, 0o777);
      const socket = folder + "/api.sock";
      ensure(
        Buffer.byteLength(socket) < 104,
        "Workspace path too long for inference socket",
      );
      try {
        const boot = await docker(
          [
            ...isolation(name, true),
            "-d",
            ...mount(file, "/model.gguf"),
            ...mount(folder, "/ipc", true),
            images.llama,
            "--offline",
            "--no-webui",
            "--host",
            "/ipc/api.sock",
            "-m",
            "/model.gguf",
            "-c",
            "32768",
            "-np",
            "1",
            "--threads",
            "2",
          ],
          signal,
        );
        ensure(
          boot.code === 0,
          "Inference startup failed. Check prepared image, model permissions and memory.",
        );
        const body = JSON.stringify({
          messages: [
            { role: "system", content: system },
            { role: "user", content: prompt },
          ],
          temperature: 0,
          max_tokens: max,
          cache_prompt: false,
          response_format: {
            type: "json_schema",
            json_schema: { name: "output", strict: true, schema: jsonSchema },
          },
        });
        let raw: unknown;
        for (;;) {
          try {
            raw = await post(socket, body, signal);
            break;
          } catch (e) {
            if (!/ENOENT|ECONNREFUSED|loading/.test(String(e))) throw e;
            const alive = await docker(
              ["inspect", "--format", "{{.State.Running}}", name],
              signal,
            );
            ensure(
              alive.code === 0 && alive.log.trim() === "true",
              "Inference exited while loading GGUF",
            );
            await delay(500, undefined, { signal });
          }
        }
        const response = z
          .object({
            choices: z
              .array(z.object({ message: z.object({ content: z.string() }) }))
              .min(1),
            usage: z.object({ total_tokens: z.number().int().positive() }),
          })
          .parse(raw);
        state.tokens += response.usage.total_tokens - estimate - max;
        checkpoint();
        ensure(state.tokens <= c.budgets.maxTokens, "Token budget exceeded");
        return schema.parse(JSON.parse(response.choices[0]!.message.content));
      } finally {
        try {
          await stop(name);
        } finally {
          rmSync(folder, { recursive: true, force: true });
        }
      }
    },
  };
}
