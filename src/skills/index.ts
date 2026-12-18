import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { privateFile, home, hash, save, ensure, json } from "../domain/fs.js";
import { native } from "../sandbox/index.js";
import type { Model } from "../domain/types.js";

const field = z.string().regex(/^[A-Za-z][A-Za-z0-9 _-]{0,63}$/);
const scalar = z.union([
  z.string().max(1024),
  z.number(),
  z.boolean(),
  z.null(),
]);
export const Rows = z.array(z.record(field, scalar)).max(10000);
const Tests = z.strictObject({
  cases: z
    .array(z.strictObject({ input: Rows, expected: Rows }))
    .min(2)
    .max(8),
});
const Steps = z.strictObject({
  steps: z
    .array(
      z.strictObject({
        op: z.enum([
          "eq",
          "gt",
          "lt",
          "sort",
          "select",
          "sum",
          "count",
          "rename",
          "add",
          "multiply",
          "divide",
        ]),
        field,
        by: field.optional(),
        as: field.optional(),
        value: scalar.optional(),
        fields: z.array(field).min(1).max(32).optional(),
        descending: z.boolean().default(false),
      }),
    )
    .min(1)
    .max(16),
});
export const Definition = z.strictObject({ ...Tests.shape, ...Steps.shape });
export type Definition = z.infer<typeof Definition>;
export const SkillName = z.string().regex(/^[a-z][a-z0-9-]{1,40}$/);
export const SkillRef = z.string().regex(/^[a-z][a-z0-9-]{1,40}@[a-f0-9]{64}$/);
const folder = () => privateFile("skills");
export const Descriptor = z.object({
  name: z.string(),
  version: z.string(),
  capability: z.string(),
  tool: z.string(),
  input: z.string(),
  output: z.string(),
  permission: z.string(),
  acceptance: z.string(),
  limits: z.string(),
});
export function skills() {
  const stock = [
    [
      "engineering",
      "Build web apps, APIs and libraries",
      "Docker",
      "approved manifest",
      "source",
      "build and tests",
    ],
    [
      "architecture",
      "Infer supported graphs",
      "analyzer",
      "references",
      "evidence",
      "citation links",
    ],
    [
      "ui",
      "Design accessible interfaces",
      "React",
      "spec",
      "UI",
      "browser flows",
    ],
    [
      "graphic",
      "Compose vector art and motion",
      "Inkscape + FFmpeg",
      "layers",
      "SVG PNG JPG MP4",
      "raster dimensions",
    ],
    [
      "scene",
      "Render 3D animation",
      "Blender + FFmpeg",
      "objects",
      "GLB BLEND PNG JPG MP4",
      "camera, mesh, decode",
    ],
    [
      "video",
      "Edit and composite timelines",
      "FFmpeg",
      "clips",
      "MP4 WebM",
      "decode, sync, samples",
    ],
    [
      "editor",
      "Build a timeline editor",
      "React",
      "wish",
      "application",
      "bundle checks",
    ],
    [
      "audio",
      "Mix and fade tracks",
      "FFmpeg",
      "audio clips",
      "MP3 WAV",
      "duration and decode",
    ],
    [
      "data",
      "Compose reusable transformations",
      "Python",
      "JSON rows",
      "JSON rows",
      "fixture comparisons",
    ],
    [
      "qa",
      "Verify generated modules",
      "Docker",
      "source",
      "report",
      "functional tests",
    ],
    [
      "devops",
      "Prepare manual releases",
      "packager",
      "source",
      "workflow",
      "inventory",
    ],
    [
      "security",
      "Scan local code",
      "Semgrep, Gitleaks, OSV",
      "source",
      "report",
      "fail closed",
    ],
  ].map(([name, capability, tool, input, output, acceptance]) =>
    Descriptor.parse({
      name,
      capability,
      tool,
      input,
      output,
      acceptance,
      version: "1",
      permission: "local workspace",
      limits: "genie.config.json budgets",
    }),
  );
  for (const file of existsSync(folder()) ? readdirSync(folder()) : []) {
    const ref = file.slice(0, -5);
    if (!file.endsWith(".json") || !SkillRef.safeParse(ref).success) continue;
    const d = loadSkill(ref);
    stock.push({
      ...stock[8]!,
      name: ref.split("@")[0]!,
      version: ref.split("@")[1]!,
      capability: d.description,
      permission: "job JSON only",
      limits: "16 steps, 10000 rows, 10 s",
      acceptance: d.definition.cases.length + " regression fixtures",
    });
  }
  return stock;
}
export function loadSkill(ref: string) {
  const record = z
    .strictObject({
      description: z.string().min(1).max(300),
      definition: Definition,
    })
    .parse(json(privateFile("skills/" + SkillRef.parse(ref) + ".json")));
  ensure(
    ref.endsWith("@" + hash(JSON.stringify(record))),
    "Skill checksum mismatch",
  );
  return record;
}
export async function applySkill(
  def: Definition,
  s: AbortSignal,
  rows?: z.infer<typeof Rows>,
) {
  const d = Definition.parse(def);
  ensure(
    new Set(d.cases.map((c) => JSON.stringify(c.input))).size >= 2 &&
      d.cases.some(
        (c) => c.expected.length && !isDeepStrictEqual(c.input, c.expected),
      ),
    "Supply distinct nontrivial regression fixtures",
  );
  const parent = privateFile("tests");
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(parent, "skill-"));
  try {
    const inputs = d.cases.map((c) => c.input);
    if (rows) inputs.push(Rows.parse(rows));
    ensure(JSON.stringify(inputs).length <= 1000000, "Skill input too large");
    save(join(dir, "job.json"), { steps: d.steps, inputs });
    const results = z
      .array(Rows)
      .parse(
        JSON.parse(
          await native(
            "python3",
            dir,
            ["-I", "-S", "/render.py"],
            AbortSignal.any([s, AbortSignal.timeout(10000)]),
            join(home, "src/skills/transform.py"),
          ),
        ),
      );
    ensure(
      results.length === inputs.length &&
        d.cases.every((c, i) => isDeepStrictEqual(c.expected, results[i])),
      "Independent regression fixtures failed",
    );
    return rows ? results.at(-1) : undefined;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
export async function design(
  model: Model,
  description: string,
  fields: string[],
  tests?: z.infer<typeof Tests>,
  error?: string,
) {
  const suite =
    tests ??
    (await model.ask(
      "Design independent input and expected JSON row fixtures, including an edge case. Use fictitious values.",
      { description, fields },
      Tests,
    ));
  return {
    suite,
    implement: async () =>
      Definition.parse({
        ...suite,
        ...(await model.ask(
          "Implement a data transform. Sum and count group by 'by' and store into 'as'. Arithmetic uses 'by' or 'value'. Tests cannot be changed.",
          { description, fields, error },
          Steps,
        )),
      }),
  };
}
export function register(
  name: string,
  description: string,
  definition: Definition,
) {
  const record = {
    description: description.slice(0, 300),
    definition: Definition.parse(definition),
  };
  const ref = SkillName.parse(name) + "@" + hash(JSON.stringify(record));
  save(privateFile("skills/" + ref + ".json"), record);
  return ref;
}
