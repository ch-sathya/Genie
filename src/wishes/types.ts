import { Game } from "../games/index.js";
import { z } from "zod";
import { runId } from "../domain/types.js";
import { Recipe } from "../media/types.js";
import { Definition, SkillName, SkillRef } from "../skills/index.js";
export const Mode = z.enum([
  "auto",
  "software",
  "editor",
  "graphic",
  "scene",
  "video",
  "audio",
  "data",
]);
export const Request = z.strictObject({
  approved: z.literal(true),
  text: z.string().trim().min(1).max(10000),
  mode: Mode.default("auto"),
  tokens: z.int().positive().max(2000000).optional(),
  model: z
    .string()
    .regex(/^[a-zA-Z0-9_.-]+\.gguf$/)
    .optional(),
  recipe: Recipe.optional(),
  game: Game.optional(),
  skill: SkillRef.optional(),
  create: SkillName.optional(),
  definition: Definition.optional(),
  seconds: z.int().min(1).max(86400).optional(),
});
export type Request = z.infer<typeof Request>;
export const Artifact = z.object({
  name: z.string(),
  bytes: z.number(),
  sha256: z.string(),
});
export const Wish = z.object({
  id: runId,
  text: z.string(),
  created: z.string(),
  status: z.enum(["ready", "running", "completed", "failed", "cancelled"]),
  stage: z.string(),
  steps: z.array(z.string()),
  mode: Mode,
  attempts: z.number(),
  tokens: z.number(),
  elapsedMs: z.number(),
  checks: z.array(z.string()),
  error: z.string().optional(),
  output: z.string().optional(),
  run: runId.optional(),
  skill: SkillRef.optional(),
  artifacts: z.array(Artifact),
});
export type Wish = z.infer<typeof Wish>;
export function route(r: Request): Request["mode"] {
  if (r.game) return "software";
  if (r.recipe) return r.recipe.kind;
  if (r.skill || r.create) return "data";
  if (r.mode !== "auto") return r.mode;
  const t = r.text.toLowerCase();
  if (
    /\b(video|film|timeline) editor[.!? ]*$/.test(t) &&
    !/\b(custom|plugin|api|mobile|ios|android|cloud|collaborative)\b/.test(t)
  )
    return "editor";
  if (
    /\b(app|application|platform|website|library|api|dashboard|backend|editor|software|tool|service)\b/.test(
      t,
    )
  )
    return "software";
  if (
    /\b(game|videogame)\b/.test(t) &&
    !/\b(poster|illustration|thumbnail|soundtrack|video clip|footage)\b/.test(t)
  )
    return "software";
  if (/\b(3d|blender|glb|mesh)\b/.test(t)) return "scene";
  if (/\b(video|footage|montage|movie|clips?|mp4|webm)\b/.test(t))
    return "video";
  if (/\b(audio|wav|mp3|podcast|soundtrack)\b/.test(t)) return "audio";
  if (/\b(2d|poster|illustration|graphic|svg|png|jpeg|thumbnail)\b/.test(t))
    return "graphic";
  return "auto";
}

// Only offer the bundled, unchanged game for an unqualified automatic request.
export function bundledSnake(r: Request, attachments: number) {
  return (
    r.mode === "auto" &&
    !r.recipe &&
    !r.skill &&
    !r.create &&
    !attachments &&
    /^(?:(?:create|make|build|play)\s+)?(?:a\s+)?(?:(?:simple|classic|basic)\s+)?snake\s+game[.!?]*$/i.test(
      r.text.trim(),
    )
  );
}
