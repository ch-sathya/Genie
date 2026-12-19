import { zipSync } from "fflate";
import { join } from "node:path";
import { readdirSync, statSync, chmodSync } from "node:fs";
import { build } from "esbuild";
import { atomic, ensure, home, json, readBounded, safe } from "../domain/fs.js";
import { materialize } from "../generation/index.js";
import { isolated, images, mount, readiness } from "../sandbox/index.js";

import { scans, inventory } from "../security/index.js";
import type { Files, Settings } from "../domain/types.js";
import { restricted } from "../branding/index.js";
export function archive(dir: string, out: string) {
  const content: Record<string, Uint8Array> = Object.create(null);
  let total = 0;
  for (const file of readdirSync(dir, {
    recursive: true,
    encoding: "utf8",
  }).sort()) {
    if (
      /(^|\/)(node_modules|\.git|\.venv|__pycache__|\.env|\.genie|\.cache)(\/|$)/.test(
        file,
      )
    )
      continue;
    const path = safe(dir, file);
    if (!isFile(path)) continue;
    const body = readBounded(path);
    total += body.length;
    ensure(total < 64000000, "Archive too large");
    content[file] = body;
  }
  atomic(
    out,
    Buffer.from(zipSync(content, { level: 6, mtime: new Date(2020, 0, 1) })),
  );
}

const isFile = (path: string) => statSync(path).isFile();
export async function packageEditor(
  work: string,
  c: Settings,
  signal: AbortSignal,
) {
  const files: Files = {};
  for (const name of [
    "studio/editor.tsx",
    "studio/client.ts",
    "studio/editor.css",
    "scripts/editor.mjs",
    "src/studio/http.ts",
    "src/studio/deployment.ts",
    "src/inference/endpoint.ts",
    "src/media/glb.ts",
    "src/studio/portable.ts",
    "src/media/types.ts",
    "src/media/index.ts",
    "src/media/mix.ts",
    "src/domain/fs.ts",
    "src/sandbox/index.ts",
  ]) {
    files["editor/" + name] = readBounded(safe(home, name)).toString();
  }
  const lock = json<{ packages: Record<string, { version: string }> }>(
    safe(home, "package-lock.json"),
  );
  const packages = Object.fromEntries(
    Object.entries(lock.packages).filter(([key]) =>
      /^node_modules\/(@esbuild\/[^/]+|esbuild|lucide-react|react|react-dom|scheduler|three|zod)$/.test(
        key,
      ),
    ),
  );
  const dependencies = Object.fromEntries(
    Object.entries(packages)
      .filter(([k]) => !k.includes("@"))
      .map(([k, p]) => [k.slice(13), p.version]),
  );
  for (const dep of Object.keys(dependencies))
    files["editor/licenses/" + dep + ".txt"] = readBounded(
      safe(
        home,
        "node_modules/" +
          dep +
          (dep === "esbuild" ? "/LICENSE.md" : "/LICENSE"),
      ),
    ).toString();
  files["editor/.github/workflows/verify.yml"] = readBounded(
    safe(home, "templates/editor-workflow.yml"),
  ).toString();
  const root = {
    name: c.project.namespace + "/timeline-editor",
    version: "1.0.0",
    dependencies,
  };
  files["editor/package-lock.json"] = JSON.stringify(
    {
      name: root.name,
      version: root.version,
      lockfileVersion: 3,
      packages: { "": root, ...packages },
    },
    null,
    2,
  );
  files["editor/package.json"] = JSON.stringify(
    {
      ...root,
      private: true,
      type: "module",
      scripts: {
        build: "node scripts/editor.mjs",
        start: "node dist/start.mjs",
      },
    },
    null,
    2,
  );
  files["editor/SBOM.json"] = JSON.stringify(inventory(files), null, 2);
  files["editor/README.md"] =
    "# " +
    c.project.name +
    " Editor\n\nOn Linux with Node 22+, FFmpeg, ffprobe, DejaVu fonts, util-linux and Bubblewrap run npm start. Open the printed private link. Keep your clips in attachment order. Exported media and approvals are in renders/. Sessions bind to IPv4 loopback. Keep renders private.\n\nTo rebuild with a prepared npm cache run npm ci --offline --ignore-scripts and npm run build. No model or internet service required.";
  files["editor/.gitignore"] = "renders/\n.jobs/\nnode_modules/\n";
  files["editor/src/studio/http.ts"] = files[
    "editor/src/studio/http.ts"
  ]!.replaceAll("Genie ·", c.project.name + " ·");
  files["editor/studio/editor.tsx"] = files[
    "editor/studio/editor.tsx"
  ]!.replaceAll("Genie Cut", c.project.name + " Cut");
  files["editor/studio/editor.css"] = files[
    "editor/studio/editor.css"
  ]!.replaceAll("#baff70", c.branding.primaryColor).replace(
    "color: #111",
    "color:#fff",
  );
  ensure(
    !restricted(files["editor/studio/editor.tsx"]!, c.branding.forbiddenTerms),
    "Restricted editor brand",
  );
  const dir = join(work, "bundle");
  materialize(dir, files, []);
  await readiness(signal);
  const checks = await scans(dir, files, signal);
  ensure(
    checks.every((x) => x.passed),
    "Editor verification failed " +
      checks
        .filter((x) => !x.passed)
        .map((x) => x.detail)
        .join(", "),
  );
  signal.throwIfAborted();
  const common = {
    absWorkingDir: join(dir, "editor"),
    nodePaths: [join(home, "node_modules")],
    bundle: true,
    minify: true,
    legalComments: "inline" as const,
    target: "es2022",
  };
  await build({
    ...common,
    entryPoints: ["studio/editor.tsx"],
    jsx: "automatic",
    outfile: "dist/editor.js",
  });
  await build({
    ...common,
    entryPoints: ["src/studio/portable.ts"],
    platform: "node",
    format: "esm",
    outfile: "dist/start.mjs",
  });
  const edition = join(dir, "editor");
  for (const f of [
    "dist",
    "dist/start.mjs",
    "dist/editor.js",
    "dist/editor.css",
  ])
    chmodSync(join(edition, f), f === "dist" ? 0o755 : 0o644);
  const tools = join(work, "tools");
  materialize(
    tools,
    Object.fromEntries(
      [
        "templates/library/package.json",
        "templates/library/package-lock.json",
        "scripts/check-editor.mjs",
      ].map((f) => [
        f.split("/").at(-1)!,
        readBounded(safe(home, f)).toString(),
      ]),
    ),
    [],
  );
  const result = await isolated(
    images.node,
    [
      ...mount(edition, "/edition"),
      ...mount(tools, "/suite"),
      "-e",
      "AWS_EXECUTION_ENV=AWS_Lambda_nodejs22.x",
      "-w",
      "/tmp",
    ],
    [
      "sh",
      "-ec",
      "cp -r /cache /tmp/cache && cp /suite/* . && npm ci --ignore-scripts --offline --no-audit --no-fund --cache /tmp/cache && node check-editor.mjs",
    ],
    signal,
  );
  ensure(
    result.code === 0 && result.log.includes("Timeline acceptance passed"),
    "Editor browser acceptance failed " + result.log.slice(-600),
  );
  archive(dir, join(work, "editor.zip"));
  return [
    ...checks.map((x) => x.name),
    "Locked dependency inventory",
    "Client and server bundles",
    "Editor browser acceptance and startup time",
  ];
}
