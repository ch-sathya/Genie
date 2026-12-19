import type { endpoint } from "../inference/endpoint.js";
import { z } from "zod";
const budget = (max: number) => z.number().int().positive().max(max);
const color = z.string().regex(/^#[\da-fA-F]{6}$/);
const label = z.string().trim().min(1).max(80);
export const Config = z.strictObject({
  schemaVersion: z.literal(1),
  project: z.strictObject({
    name: z.string().regex(/^[A-Za-z][A-Za-z0-9 -]{0,45}$/),
    namespace: z.string().regex(/^@[a-z][a-z0-9-]{0,40}$/),
    trademarks: z.array(label).max(20),
    target: z.enum(["web", "api", "fullstack", "library"]),
    frontend: z.enum(["react-typescript", "react-javascript"]),
    backend: z.enum(["fastapi", "node-typescript", "node-javascript"]),
    database: z.enum(["sqlite", "postgresql"]),
  }),
  branding: z.strictObject({
    primaryColor: color,
    secondaryColor: color,
    logo: z.string().nullable(),
    forbiddenTerms: z.array(label).max(100),
  }),
  inference: z.strictObject({
    provider: z.literal("llama.cpp"),
    modelPath: z.string().min(1),
    runtime: z.enum(["native", "docker"]).optional(),
    contextSize: budget(32768).min(1024).optional(),
    threads: budget(32).optional(),
    network: z.literal(false),
  }),
  security: z.strictObject({
    requireAuthorization: z.literal(true),
    sandbox: z.literal("docker"),
    failClosed: z.literal(true),
  }),
  budgets: z.strictObject({
    maxRepairAttempts: z.number().int().min(0).max(20),
    maxRuntimeSeconds: budget(86400),
    maxTokens: budget(2000000),
    commandSeconds: budget(3600).default(600),
  }),
});
export type Settings = z.infer<typeof Config> & {
  endpoint?: ReturnType<typeof endpoint>;
};
export const Manifest = z
  .strictObject({
    basis: z.enum(["owned", "licensed", "written-permission"]),
    permission: z.string().trim().min(4).max(500),
    purpose: z.literal("local-clean-room"),
    inputs: z
      .array(
        z.strictObject({
          path: z.string().min(1).max(240),
          role: z.enum(["requirements", "reference", "logo"]),
        }),
      )
      .min(1)
      .max(100),
  })
  .refine(
    (x) =>
      x.inputs.some((i) => i.role === "requirements") &&
      new Set(x.inputs.map((i) => i.path)).size === x.inputs.length,
    "Provide requirements and unique input paths",
  );
export type Asset = z.infer<typeof Manifest>["inputs"][number] & {
  bytes: Buffer;
  hash: string;
};
export const runId = z.string().uuid();
export type Files = Record<string, string>;
export type Model = {
  compact?: boolean;
  ask<T>(system: string, data: unknown, schema: z.ZodType<T>): Promise<T>;
};
export const stages = [
  "created",
  "analyzed",
  "specified",
  "planned",
  "generated",
  "verified",
  "finalized",
] as const;
export type Stage = (typeof stages)[number];
export interface State {
  id: string;
  manifest: string;
  approval: string;
  stage: Stage;
  status: "running" | "failed" | "cancelled" | "paused" | "completed";
  attempts: number;
  tokens: number;
  elapsedMs: number;
  error?: string;
  output?: string;
  revision: number;
  modules?: { completed: number; total: number };
  checks: Check[];
}
export type Check = { name: string; passed: boolean; detail: string };
export function targets(c: Settings) {
  const p = c.project,
    web = ["web", "fullstack"].includes(p.target),
    lib = p.target === "library",
    api = p.target !== "web" && !lib;
  return {
    web,
    lib,
    api,
    python: !web || api ? p.backend === "fastapi" : false,
    node: p.target !== "web" && p.backend !== "fastapi",
    ui: p.frontend.endsWith("typescript") ? "tsx" : "jsx",
    ext: p.backend.endsWith("typescript") ? "ts" : "js",
  };
}
