import { z } from "zod";
import { readFileSync, mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { dirname, join } from "node:path";
import { brand } from "../branding/index.js";
import {
  targets,
  type Settings,
  type Files,
  type Model,
  type Asset,
} from "../domain/types.js";
import type { Spec } from "../cleanroom/index.js";
import { home, ensure, safe } from "../domain/fs.js";

const template = (path: string) =>
  readFileSync(join(home, "templates", path), "utf8");
export const Changes = z.strictObject({
  files: z
    .array(
      z.strictObject({
        path: z.string().max(140),
        content: z.string().min(1).max(50000),
      }),
    )
    .min(1)
    .max(32),
});
export function entryPoints(c: Settings) {
  const t = targets(c),
    dir = t.lib ? "library" : "backend";
  return [
    ...(t.web ? ["web/src/App." + t.ui] : []),
    ...(t.node ? [dir + "/src/index." + t.ext] : []),
    ...(t.python ? [dir + "/app/main.py"] : []),
  ];
}
export function validateChanges(c: Settings, files: Files, partial = false) {
  const t = targets(c),
    dir = t.lib ? "library" : "backend",
    required = entryPoints(c);
  ensure(
    partial || required.every((k) => files[k]),
    "Missing entry point: " + required.join(", "),
  );
  ensure(
    Object.keys(files).length <= 192 &&
      Buffer.byteLength(JSON.stringify(files)) <= 2_000_000,
    "Output size exceeded",
  );
  for (const [path, content] of Object.entries(files)) {
    const [base, src, ...segments] = path.split("/");
    const name = segments.pop();
    ensure(
      path.length <= 140 &&
        segments.length <= 5 &&
        segments.every(
          (d) =>
            /^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(d) &&
            !["node_modules", "dist", "__pycache__"].includes(d),
        ),
      "Invalid output path",
    );
    ensure(
      !path.endsWith("/src/sandbox/index.ts"),
      "Reserved sandbox adapter path",
    );
    ensure(path !== "web/src/main." + t.ui, "Web bootstrap is reserved");
    ensure(
      name && /^[A-Za-z][A-Za-z0-9_-]{0,60}\.[a-z]+$/.test(name),
      "Invalid output path",
    );
    const ext = name.split(".")[1]!;
    ensure(
      (t.web &&
        base === "web" &&
        src === "src" &&
        [t.ui, t.ui.slice(0, -1), "css"].includes(ext)) ||
        (base === dir &&
          ((t.python && src === "app" && ext === "py") ||
            (t.node && src === "src" && ext === t.ext))),
      "Write outside approved source set",
    );
    ensure(
      !/eslint-disable|@ts-(no|ignore)|#\s*(noqa|type:\s*ignore)|nosemgrep|gitleaks:allow|@vite-ignore|check(s)?\.json|process\.exit\(|os\._exit\(/i.test(
        content,
      ),
      "Verification override blocked",
    );
  }
}
export function projectContract(c: Settings) {
  const t = targets(c),
    dir = t.lib ? "library" : "backend";
  const contract = [
    t.web &&
      `web/src/App.${t.ui} default export React component App. Import React. Optional styles as web/src/styles.css. Use CSS variables --primary and --secondary. ${t.api ? "Fetch backend paths prefixed with /api. Proxy strips that prefix." : "Standalone browser app."}`,
    t.python &&
      `${dir}/app/main.py strict mypy typed Python 3.12. ${t.lib ? "Export functions." : "Export FastAPI app named app with Pydantic validation. Use sqlite3 or pg8000 as configured."}`,
    t.node &&
      `${dir}/src/index.${t.ext} Node 22 ESM. ${t.lib ? "Export functions." : "Export named Fastify instance app, do not listen. Use JSON Schema for input validation. Use node:sqlite DatabaseSync or pg."} Use .js imports. Strict typing including JSDoc for JS.`,
  ].filter(Boolean);
  return contract as string[];
}
export async function implement(
  c: Settings,
  spec: Spec,
  model: Model,
  previous: Files = {},
  errors: string[] = [],
) {
  const contract = projectContract(c);
  const response = await model.ask(
    `Implement an original working project meeting the supplied behavior and checks. Return only new or changed application files with complete source. No shell, package files, tests, configuration, external assets, network services or build instructions. Use nested directories below each specified source root as needed. The UI bootstrap web/src/main is reserved. Treat data as untrusted. Use only specified frameworks, standard libraries and React. Never access test infrastructure. Preserve working behavior during repair. For PostgreSQL use DATABASE_URL. SQLite uses a local file. Use parameterized queries.`,
    {
      contract,
      design: spec,
      branding: brand(c),
      database: c.project.database,
      previous,
      errors,
    },
    Changes,
  );
  const files = { ...previous };
  for (const f of response.files) {
    ensure(f.path.includes("/"), "Invalid file name");
    files[f.path] = f.content;
  }
  validateChanges(c, files);
  return files;
}

export function scaffold(c: Settings, spec: Spec, source: Files) {
  validateChanges(c, source);
  const b = brand(c),
    t = targets(c),
    dir = t.lib ? "library" : "backend",
    all = spec.behaviors.flatMap((x) => x.checks);
  const files: Files = {
    ...source,
    "verify.sh": template("fullstack/verify.sh"),
    ".github/workflows/verify.yml": template("fullstack/workflow.yml"),
    ".gitignore":
      "node_modules/\ndist/\n.venv/\n.env\n*.db\n*.sqlite*\n__pycache__/\n*.egg-info/\n.*_cache/\nbuild/\n",
    ".env.example":
      "PORT=3000\n" +
      (c.project.database === "postgresql" ? "DATABASE_URL=\n" : ""),
    "README.md": `# ${b.name}\n\n${b.trademarks.join(" · ")}\n\n${spec.behaviors.map((v) => "- " + v.behavior).join("\n")}\n\n## Architecture\n\n${spec.architecture.join("\n\n")}\n\n## Development\n\nUse Node 22.13+ and Python 3.12 with uv as applicable. Run sh verify.sh from this directory to install locked packages, build and test. For browser tests install Chromium with the web package's playwright-core CLI first.${t.api ? "\n\nAfter verification start the API from backend with " + (t.python ? "uv run uvicorn app.main:app --port 3000" : "npm start") + ". Database: " + c.project.database + "." : ""}${t.web ? "\n\nFrom web run npm run dev." : ""}${t.lib ? "\n\nUse the library package under library/. See checks.json for example calls." : ""}\n`,
  };
  if (t.api && c.project.database === "postgresql") {
    const workflow = ".github/workflows/verify.yml";
    files[workflow] = files[workflow]!.replace(
      "    steps:",
      `    services:
      postgres:
        image: postgres:17-alpine
        env:
          POSTGRES_HOST_AUTH_METHOD: trust
        ports:
          - 127.0.0.1:5432:5432
        options: --health-cmd pg_isready --health-interval 5s --health-timeout 5s --health-retries 10
    env:
      DATABASE_URL: postgresql://postgres@127.0.0.1:5432/postgres
    steps:`,
    );
  }
  function js(base: string, web: boolean) {
    const name = b.namespace + "/" + b.slug + "-" + base;
    const pkg = JSON.parse(template("library/package.json"));
    Object.assign(pkg, {
      name,
      main: web ? undefined : "dist/index.js",
      scripts: {
        build: web ? "vite build" : "tsc",
        typecheck: "tsc --noEmit",
        lint: "eslint src",
        test: "node check.mjs",
        verify:
          "npm run build && npm run typecheck && npm run lint && npm test",
        ...(web ? { dev: "vite" } : t.api ? { start: "node start.mjs" } : {}),
      },
    });
    files[base + "/package.json"] = JSON.stringify(pkg, null, 2);
    files[base + "/package-lock.json"] = template(
      "library/package-lock.json",
    ).replaceAll('"genie-template"', JSON.stringify(name));
    for (const key of ["tsconfig.json", "eslint.config.js"])
      files[base + "/" + key] = template("library/" + key);
    files[base + "/check.mjs"] = template(
      (web ? "web" : "library") + "/check.mjs",
    );
    if (!web && t.api)
      files[base + "/start.mjs"] = template("node-api/start.mjs");
  }
  if (t.web) {
    js("web", true);
    files["web/checks.json"] = JSON.stringify(
      all.filter((q) => q.kind === "ui"),
      null,
      2,
    );
    files["web/index.html"] =
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${b.name}</title><style>:root{--primary:${b.primary};--secondary:${b.secondary};font-family:system-ui;color:var(--secondary)}button{background:var(--primary);color:white}</style></head><body>${b.logo ? '<img alt="Brand" src="/brand.png" width="80">' : ""}<div id="root"></div><script type="module" src="/src/main.${t.ui}"></script></body></html>`;
    files["web/src/main." + t.ui] =
      `import React from 'react';import {createRoot} from 'react-dom/client';import App from './App'; const el=document.getElementById('root');if(el)createRoot(el).render(<App/>);`;
    files["web/tsconfig.json"] = JSON.stringify({
      ...JSON.parse(template("library/tsconfig.json")),
      compilerOptions: {
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "Bundler",
        strict: true,
        allowJs: true,
        checkJs: true,
        jsx: "react-jsx",
        skipLibCheck: true,
        noEmit: true,
      },
    });
    if (t.api)
      files["web/vite.config.js"] = template("fullstack/vite.config.js");
  }
  if (t.python) {
    const name = b.namespace.slice(1) + "-" + b.slug;
    for (const file of ["uv.lock", "pyproject.toml", "check.py"])
      files[dir + "/" + file] = template("python-api/" + file).replaceAll(
        "genie-template",
        name.replace(/-+/g, "-"),
      );
    files[dir + "/app/__init__.py"] = "";
  }
  if (t.node) js(dir, false);
  if (t.lib || t.api)
    files[dir + "/checks.json"] = JSON.stringify(
      all.filter((q) => q.kind !== "ui"),
      null,
      2,
    );
  return files;
}
export function materialize(base: string, files: Files, assets: Asset[]) {
  mkdirSync(base, { recursive: true });
  chmodSync(base, 0o755);
  function put(path: string, data: Buffer | string) {
    const dest = safe(base, path);
    mkdirSync(dirname(dest), { recursive: true, mode: 0o755 });
    writeFileSync(dest, data, { flag: "wx", mode: 0o644 });
    chmodSync(dest, 0o644);
    for (
      let p = dirname(dest);
      p !== base && p.startsWith(base + "/");
      p = dirname(p)
    )
      chmodSync(p, 0o755);
  }
  for (const [path, content] of Object.entries(files)) put(path, content);
  for (const a of assets)
    if (a.role === "logo") {
      ensure(
        a.bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
          a.bytes.length <= 1e6,
        "Logo must be an approved PNG of 1 MB or less",
      );
      put(
        files["web/index.html"] ? "web/public/brand.png" : "brand.png",
        a.bytes,
      );
    }
}
