import { encodeGLB } from "./glb.js";
import { join } from "node:path";
import { atomic, save, home, ensure, readBounded } from "../domain/fs.js";
import { native } from "../sandbox/index.js";
import { Recipe, lengthOf } from "./types.js";
import { inspect, montage } from "./mix.js";
export const limit = 256 * 1024 * 1024;
function svg(p: Extract<Recipe, { kind: "graphic" }>) {
  const layers = p.layers.map((l) => {
    const { x, y, width: w, height: h, color } = l,
      attrs = `fill="${color}" transform="rotate(${l.angle} ${x} ${y})"`;
    switch (l.shape) {
      case "ellipse":
        return `<ellipse cx="${x}" cy="${y}" rx="${Math.abs(w / 2)}" ry="${Math.abs(h / 2)}" ${attrs}/>`;
      case "line":
        return `<line x1="${x}" y1="${y}" x2="${x + w}" y2="${y + h}" stroke-width="3" stroke="${color}" ${attrs}/>`;
      case "text":
        return `<text x="${x}" y="${y}" font-family="DejaVu Sans" font-size="${Math.abs(h)}" ${attrs}>${l.text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</text>`;
      case "rect":
        return `<rect x="${x}" y="${y}" width="${Math.abs(w)}" height="${Math.abs(h)}" ${attrs}/>`;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${p.width}" height="${p.height}">${p.background === "transparent" ? "" : `<rect width="100%" height="100%" fill="${p.background}"/>`}${layers.join("")}</svg>`;
}
export async function render(
  dir: string,
  recipe: Recipe,
  files: string[],
  s: AbortSignal,
) {
  const p = Recipe.parse(recipe);
  const ff = (...args: string[]) =>
    native(
      "ffmpeg",
      dir,
      [
        "-nostdin",
        "-v",
        "error",
        "-xerror",
        "-filter_complex_threads",
        "2",
        ...args,
      ],
      s,
    );
  save(join(dir, "project.json"), p);
  const delivery = ["project.json"],
    checks = ["Validated project v1"];
  const movie = p.format === "mp4" || p.format === "webm",
    mix = p.kind === "video" || p.kind === "audio";
  const duration = mix ? lengthOf(p) : movie ? p.duration : 0;
  if (p.kind !== "audio")
    ensure(
      p.width * p.height * Math.max(1, duration * p.fps) <=
        (p.kind === "scene" ? 80e6 : 9e9),
      "Render exceeds pixel budget",
    );
  if (mix) {
    await ff(...(await montage(p, files, dir, s)));
  } else {
    const still = p.kind === "graphic" ? "frame.png" : "frame-0001.png";
    if (p.kind === "graphic") {
      atomic(join(dir, "art.svg"), svg(p));
      await native(
        "inkscape",
        dir,
        ["art.svg", "--export-filename=frame.png"],
        s,
      );
      delivery.push("art.svg");
    } else {
      ensure(
        Math.hypot(...p.camera) > 0.1 &&
          p.objects.every((o) => o.scale.every((v) => v > 0)),
        "Invalid scene geometry",
      );
      if (process.platform === "win32" && p.format === "glb") {
        s.throwIfAborted();
        ensure(
          p.objects.every((o) => o.spin === 0),
          "Windows GLB export supports static models only. Use spin 0.",
        );
        atomic(join(dir, "scene.glb"), encodeGLB(p));
        return {
          delivery: ["scene.glb", ...delivery],
          checks: [
            ...checks,
            "Self-contained static GLB with " + p.objects.length + " meshes",
          ],
        };
      }
      await native(
        "blender",
        dir,
        [
          "-b",
          "-t",
          "2",
          "--factory-startup",
          "--disable-autoexec",
          "--python-exit-code",
          "1",
          "--python",
          "/render.py",
        ],
        s,
        join(home, "src/media/render.py"),
      );
      const glb = readBounded(join(dir, "scene.glb"), limit);
      ensure(
        glb.toString("ascii", 0, 4) === "glTF" &&
          glb.readUInt32LE(8) === glb.length,
        "Invalid GLB",
      );
      const scene = JSON.parse(
        glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)),
      );
      ensure(
        scene.cameras?.length &&
          scene.meshes?.length &&
          !scene.buffers.some((b: { uri?: string }) => b.uri),
        "Scene must be self-contained",
      );
      checks.push("Self-contained GLB, camera and mesh");
      delivery.push("scene.glb", "scene.blend");
    }
    delivery.push(still);
    if (p.format === "jpg") await ff("-i", still, "-q:v", "2", "result.jpg");
    if (movie) {
      const frames = Math.max(2, Math.round(p.fps * duration));
      await ff(
        ...(p.kind === "scene"
          ? ["-framerate", String(p.fps), "-i", "frame-%04d.png"]
          : [
              "-i",
              still,
              "-vf",
              `zoompan=z='1+on*0.15/${frames}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=${frames}:s=${p.width}x${p.height}:fps=${p.fps}`,
            ]),
        "-c:v",
        "libx264",
        "-threads",
        "2",
        "-pix_fmt",
        "yuv420p",
        "result.mp4",
      );
    }
    const image = await inspect(dir, still, s);
    ensure(
      image.width === p.width && image.height === p.height,
      "Incorrect still size",
    );
    if (p.kind === "graphic" && p.background === "transparent")
      ensure(/^(rgba|ya|pal8)/.test(image.pixel ?? ""), "Missing alpha");
    checks.push("Raster dimensions and format");
  }
  if (movie || mix || p.format === "jpg") {
    const file = "result." + p.format,
      info = await inspect(dir, file, s);
    if (p.kind !== "audio")
      ensure(
        info.width === p.width &&
          info.height === p.height &&
          (!movie || Math.abs(info.fps - p.fps) < 0.1),
        "Incorrect dimensions or frame rate",
      );
    if (duration)
      ensure(
        Math.abs(info.duration - duration) <
          Math.max(0.15, p.kind === "audio" ? 0 : 1.1 / p.fps) &&
          info.drift < 0.15 &&
          (!mix || info.audio),
        "Duration or stream sync mismatch",
      );
    await ff("-i", file, "-f", "null", "-");
    checks.push("Decoded " + file + " and checked stream metadata");
    if (movie) {
      const samples = await ff(
        "-i",
        file,
        "-vf",
        "select='eq(n,0)+not(mod(n,30))',scale=64:36",
        "-an",
        "-fps_mode",
        "vfr",
        "-f",
        "framemd5",
        "-",
      );
      ensure(
        samples.split("\n").some((x) => x.startsWith("0,")),
        "Missing frame samples",
      );
      atomic(join(dir, "samples.md5"), samples);
      delivery.push("samples.md5");
      if (p.kind === "video") {
        await ff(
          "-i",
          file,
          "-vf",
          "scale='min(640,iw)':-2",
          "-c:v",
          "libx264",
          "-threads",
          "2",
          "-preset",
          "veryfast",
          "-c:a",
          "aac",
          "proxy.mp4",
        );
        delivery.push("proxy.mp4");
      }
    }
    delivery.unshift(file);
  }
  return { delivery, checks };
}
