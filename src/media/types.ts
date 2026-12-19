import { z } from "zod";
const seconds = z.number().min(0).max(600),
  duration = seconds.min(0.1),
  color = z.string().regex(/^#[0-9a-fA-F]{6}$/),
  position = z.number().min(-4096).max(4096),
  dimension = z.int().min(64).max(3840).multipleOf(2),
  text = z
    .string()
    .min(1)
    .max(500)
    .regex(/^[^\x00-\x08\x0b-\x1f]+$/);
const canvas = {
  version: z.literal(1),
  width: dimension,
  height: dimension,
  fps: z.int().min(1).max(60).default(24),
};
const xy = { x: position.default(0), y: position.default(0) };
const keyframe = z.strictObject({ at: seconds, x: position, y: position });
const audio = {
  asset: z.int().min(0).max(31),
  start: seconds,
  in: seconds.default(0),
  duration,
  volume: z.number().min(0).max(3).default(1),
  fadeIn: seconds.default(0),
  fadeOut: seconds.default(0),
};
const clip = z.strictObject({
  ...audio,
  ...xy,
  track: z.int().min(0).max(15),
  audioOnly: z.boolean().default(false),
  scale: z.number().min(0.05).max(2).default(1),
  crop: z.number().min(0).max(45).default(0),
  brightness: z.number().min(-1).max(1).default(0),
  saturation: z.number().min(0).max(3).default(1),
  opacity: z.number().min(0).max(1).default(1),
  keyframes: z.array(keyframe).max(20).default([]),
});
const title = z.strictObject({
  text,
  start: seconds,
  duration,
  ...xy,
  size: z.int().min(6).max(400).default(36),
  color: color.default("#ffffff"),
  caption: z.boolean().default(false),
});
export const Timeline = z.strictObject({
  ...canvas,
  kind: z.literal("video"),
  format: z.enum(["mp4", "webm"]).default("mp4"),
  bitrate: z.int().min(100).max(50000).default(4000),
  clips: z.array(clip).max(48),
  titles: z.array(title).max(100).default([]),
});
export type Timeline = z.infer<typeof Timeline>;
export const AudioMix = z.strictObject({
  kind: z.literal("audio"),
  version: z.literal(1),
  format: z.enum(["wav", "mp3"]),
  clips: z.array(z.strictObject(audio)).min(1).max(32),
});
export const Graphic = z.strictObject({
  ...canvas,
  kind: z.literal("graphic"),
  format: z.enum(["png", "svg", "jpg", "mp4"]),
  duration: duration.default(3),
  background: color.or(z.literal("transparent")).default("#ffffff"),
  layers: z
    .array(
      z.strictObject({
        shape: z.enum(["ellipse", "rect", "text", "line"]),
        ...xy,
        width: position.default(100),
        height: position.default(100),
        color,
        text: text.default("Genie"),
        angle: z.number().min(-360).max(360).default(0),
      }),
    )
    .min(1)
    .max(200),
});
const vec = z.tuple([position, position, position]);
export const Scene = z.strictObject({
  ...canvas,
  kind: z.literal("scene"),
  format: z.enum(["png", "jpg", "mp4", "glb", "blend"]),
  duration: duration.default(3),
  camera: vec.default([5, -7, 4]),
  light: vec.default([3, -4, 6]),
  background: color.default("#212436"),
  objects: z
    .array(
      z.strictObject({
        shape: z.enum(["cube", "sphere", "torus", "cone", "cylinder", "plane"]),
        location: vec,
        scale: vec.default([1, 1, 1]),
        rotation: vec.default([0, 0, 0]),
        spin: position.default(360),
        color,
        metallic: z.number().min(0).max(1).default(0.2),
        roughness: z.number().min(0).max(1).default(0.35),
      }),
    )
    .min(1)
    .max(64),
});
// llama.cpp supports homogeneous array items more reliably than tuple schemas.
const coordinates = z.array(position).length(3);
export const SceneDraft = Scene.extend({
  camera: coordinates.catch([5, -7, 4]),
  light: coordinates.catch([3, -4, 6]),
  objects: z
    .array(
      Scene.shape.objects.element.extend({
        location: coordinates,
        spin: position.default(0),
        rotation: coordinates.default([0, 0, 0]),
        scale: coordinates.default([1, 1, 1]),
      }),
    )
    .min(1)
    .max(64),
});
export const Recipe = z.discriminatedUnion("kind", [
  Timeline,
  AudioMix,
  Graphic,
  Scene,
]);
export type Recipe = z.infer<typeof Recipe>;
export function lengthOf(t: Timeline | z.infer<typeof AudioMix>) {
  return Math.max(
    0,
    ...t.clips.map((c) => c.start + c.duration),
    ...(t.kind === "video" ? t.titles.map((c) => c.start + c.duration) : []),
  );
}
