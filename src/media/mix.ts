import { join } from "node:path";
import { atomic, ensure } from "../domain/fs.js";
import { native } from "../sandbox/index.js";
import { lengthOf, type Recipe, type Timeline } from "./types.js";
const input = (file: string) => [
  "-protocol_whitelist",
  "file",
  "-format_whitelist",
  "mov,matroska,webm,mp3,wav,flac,ogg,aac,png_pipe,jpeg_pipe,image2",
  "-i",
  file,
];
interface Probe {
  streams: {
    codec_type: string;
    width: number;
    height: number;
    avg_frame_rate: string;
    pix_fmt: string;
    duration?: string;
  }[];
  format: { duration?: string };
}
export async function inspect(dir: string, file: string, s: AbortSignal) {
  const p: Probe = JSON.parse(
    await native(
      "ffprobe",
      dir,
      [
        "-v",
        "error",
        "-show_streams",
        "-show_format",
        "-of",
        "json",
        ...input(file),
      ],
      s,
    ),
  );
  const v = p.streams.find((i) => i.codec_type === "video"),
    a = p.streams.find((i) => i.codec_type === "audio");
  const [n, d] = v?.avg_frame_rate?.split("/") ?? [];
  return {
    width: v?.width,
    height: v?.height,
    fps: Number(n) / Number(d),
    audio: !!a,
    video: !!v,
    duration: Number(p.format.duration) || 0,
    pixel: v?.pix_fmt,
    drift: Math.abs(Number(a?.duration) - Number(v?.duration)) || 0,
  };
}
type Clip = Timeline["clips"][number];
function coord(c: Clip, k: "x" | "y") {
  let value = String(c[k]),
    at = 0,
    start = c[k];
  for (const f of c.keyframes) {
    ensure(
      f.at > at && f.at <= c.duration,
      "Position keys must increase within clip",
    );
    value += `+(${f[k] - start})*clip((t-${at + c.start})/${f.at - at},0,1)`;
    start = f[k];
    at = f.at;
  }
  return value;
}
export async function montage(
  p: Extract<Recipe, { kind: "video" | "audio" }>,
  files: string[],
  dir: string,
  s: AbortSignal,
) {
  const duration = lengthOf(p),
    args: string[] = [],
    filters: string[] = [];
  ensure(
    duration >= 0.1 && duration <= 600,
    "Timeline must span 0.1–600 seconds",
  );
  const video = p.kind === "video" ? p : null;
  if (video)
    filters.push(
      `color=c=black:s=${video.width}x${video.height}:r=${video.fps}:d=${duration}[v0]`,
    );
  const sounds = ["[silence]"];
  filters.push(`anullsrc=r=48000:cl=stereo:d=${duration}[silence]`);
  let v = 0;
  const clips: Array<
    Clip | Extract<Recipe, { kind: "audio" }>["clips"][number]
  > =
    p.kind === "video"
      ? [...p.clips].sort((a, b) => a.track - b.track)
      : p.clips;
  for (const [i, c] of clips.entries()) {
    const file = files[c.asset];
    ensure(file, "Missing clip asset " + c.asset);
    const meta = await inspect(dir, file, s);
    const still = /\.(png|jpe?g)$/i.test(file);
    ensure(
      still || meta.duration + 0.06 >= c.in + c.duration,
      "Trim exceeds source duration",
    );
    ensure(c.fadeIn + c.fadeOut <= c.duration, "Fades exceed clip length");
    if (still) args.push("-loop", "1", "-framerate", String(video?.fps ?? 24));
    else args.push("-ss", String(c.in));
    args.push("-t", String(c.duration), "-threads", "1", ...input(file));
    function fades(audio: boolean) {
      const op = audio ? "afade" : "fade",
        end = audio ? "" : ":alpha=1";
      return (
        (c.fadeIn ? `,${op}=in:st=0:d=${c.fadeIn}${end}` : "") +
        (c.fadeOut
          ? `,${op}=out:st=${c.duration - c.fadeOut}:d=${c.fadeOut}${end}`
          : "")
      );
    }
    if (meta.audio) {
      filters.push(
        `[${i}:a]aresample=48000,asetpts=PTS-STARTPTS,volume=${c.volume}${fades(true)},adelay=${Math.round(c.start * 1000)}:all=1[a${i}]`,
      );
      sounds.push(`[a${i}]`);
    }
    if (video && "track" in c && !c.audioOnly && meta.video) {
      const w = Math.max(2, Math.round((video.width * c.scale) / 2) * 2),
        h = Math.max(2, Math.round((video.height * c.scale) / 2) * 2),
        cut = 1 - c.crop / 50;
      filters.push(
        `[${i}:v]setpts=PTS-STARTPTS,fps=${video.fps},crop=iw*${cut}:ih*${cut},scale=${w}:${h}:force_original_aspect_ratio=decrease,setsar=1,eq=brightness=${c.brightness}:saturation=${c.saturation},format=rgba,colorchannelmixer=aa=${c.opacity}${fades(false)},setpts=PTS+${c.start}/TB[layer${i}]`,
      );
      filters.push(
        `[v${v}][layer${i}]overlay=x='(W-w)/2+${coord(c, "x")}':y='(H-h)/2+${coord(c, "y")}':eof_action=pass:enable='gte(t,${c.start})*lt(t,${c.start + c.duration})'[v${++v}]`,
      );
    } else ensure(meta.audio, "Clip requires an audio stream");
  }
  filters.push(
    `${sounds.join("")}amix=inputs=${sounds.length}:duration=first:normalize=0,alimiter=latency=1[out]`,
  );
  if (video)
    video.titles.forEach((t, i) => {
      atomic(join(dir, "text" + i), t.text);
      filters.push(
        `[v${v}]drawtext=font='DejaVu Sans':textfile=text${i}:expansion=none:fontcolor=${t.color}:fontsize=${t.size}:x=(w-text_w)/2+${t.x}:y=${t.caption ? "h-text_h-24" : "(h-text_h)/2"}+${t.y}:box=${Number(t.caption)}:boxcolor=black@0.65:boxborderw=6:enable='between(t,${t.start},${t.start + t.duration})'[v${++v}]`,
      );
    });
  args.push("-filter_complex", filters.join(";"), "-map", "[out]");
  if (video)
    args.push(
      "-map",
      "[v" + v + "]",
      "-b:v",
      video.bitrate + "k",
      "-pix_fmt",
      "yuv420p",
      "-threads",
      "2",
      ...(video.format === "mp4"
        ? ["-c:v", "libx264", "-movflags", "+faststart", "-c:a", "aac"]
        : ["-c:v", "libvpx-vp9", "-c:a", "libopus"]),
    );
  return [...args, "-t", String(duration), "result." + p.format];
}
