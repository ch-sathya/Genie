import { join } from "node:path";
import { statSync } from "node:fs";
import { home, ensure, json, privateFile } from "../domain/fs.js";
import type { Files, Check } from "../domain/types.js";
import { images, isolated, mount } from "../sandbox/index.js";
const policy = (name: string) => join(home, "configs/policies", name);
export function inventory(files: Files) {
  const licenses = json<string[]>(policy("licenses.json"));
  const py = json<Files>(policy("python-licenses.json"));
  const list = new Map<
    string,
    { name: string; version: string; license: string; ecosystem: string }
  >();
  function add(
    name: string,
    version: string,
    license: string,
    ecosystem: string,
  ) {
    ensure(
      licenses.includes(license),
      "Unapproved or unknown dependency license: " + name,
    );
    list.set(ecosystem + name + version, { name, version, license, ecosystem });
  }
  for (const [path, data] of Object.entries(files)) {
    if (path.endsWith("package-lock.json")) {
      const packages: Record<
        string,
        {
          version: string;
          license: string;
          integrity: string;
          resolved: string;
        }
      > = JSON.parse(data).packages;
      for (const [k, p] of Object.entries(packages))
        if (k) {
          ensure(
            p.integrity?.startsWith("sha512-") &&
              p.resolved?.startsWith("https://registry.npmjs.org/"),
            "Invalid locked dependency " + k,
          );
          add(k.split("node_modules/").at(-1)!, p.version, p.license, "npm");
        }
    }
    if (path.endsWith("uv.lock")) {
      for (const chunk of data.split("[[package]]").slice(1)) {
        if (chunk.includes('source = { editable = "." }')) continue;
        const [, name, version] =
          chunk.match(/name = "([^"]+)"\r?\nversion = "([^"]+)"/) ?? [];
        ensure(
          name &&
            version &&
            chunk.includes('hash = "sha256:') &&
            chunk.includes('registry = "https://pypi.org/simple"'),
          "Invalid Python lock record",
        );
        add(name, version, py[name + "@" + version] ?? "", "PyPI");
      }
    }
  }
  ensure(list.size, "Missing dependency inventory");
  return [...list.values()];
}
export const db = () => privateFile("db");
export function currentDB(ecosystem: string) {
  const f = statSync(privateFile("db/osv-scanner/" + ecosystem + "/all.zip"), {
    throwIfNoEntry: false,
  });
  return (
    !!f && f.isFile() && f.size > 0 && Date.now() - f.mtimeMs < 7 * 86400000
  );
}
export async function scans(
  dir: string,
  files: Files,
  signal: AbortSignal,
): Promise<Check[]> {
  const checks: Check[] = [];
  const common = mount(dir, "/project");
  const secrets = await isolated(
    images.secrets,
    common,
    ["dir", "/project", "--redact", "--no-banner", "--ignore-gitleaks-allow"],
    signal,
  );
  checks.push({
    name: "secrets",
    passed: secrets.code === 0,
    detail:
      secrets.code === 0
        ? "Clean"
        : "Gitleaks failed or reported sensitive content (exit " +
          secrets.code +
          ")",
  });
  const sast = await isolated(
    images.semgrep,
    [
      ...common,
      "--entrypoint",
      "/usr/bin/env",
      ...mount(policy("rules.yml"), "/rules.yml"),
    ],
    [
      "-i",
      "HOME=/tmp",
      "PATH=/usr/local/bin:/usr/bin:/bin",
      "semgrep",
      "scan",
      "--config",
      "/rules.yml",
      "--metrics",
      "off",
      "--disable-version-check",
      "--no-git-ignore",
      "--disable-nosem",
      "--strict",
      "--error",
      "--json",
      "/project",
    ],
    signal,
  );
  const passed = sast.code === 0 && /"scanned"\s*:\s*\[\s*"/.test(sast.log);
  checks.push({
    name: "sast",
    passed,
    detail: passed
      ? "Clean"
      : "Semgrep failed (exit " +
        sast.code +
        "): " +
        (sast.log.match(/"check_id"\s*:\s*"[^"]+"/g)?.join(", ") ??
          "check rules and scanner readiness"),
  });
  const locks = Object.keys(files).filter((x) =>
    /\/(package-lock\.json|uv\.lock)$/.test(x),
  );
  const ecosystems = [
    ...new Set(locks.map((x) => (x.endsWith("uv.lock") ? "PyPI" : "npm"))),
  ];
  const ready = ecosystems.length > 0 && ecosystems.every(currentDB);
  if (!ready)
    return [
      ...checks,
      {
        name: "dependencies",
        passed: false,
        detail: "Offline DB missing or expired. Run genie prepare.",
      },
    ];
  const audit = await isolated(
    images.osv,
    [
      ...common,
      ...mount(db(), "/db"),
      "-e",
      "OSV_SCANNER_LOCAL_DB_CACHE_DIRECTORY=/db",
      "-e",
      "XDG_CACHE_HOME=/db",
    ],
    [
      "scan",
      "source",
      "--offline",
      ...locks.flatMap((k) => ["-L", "/project/" + k]),
    ],
    signal,
  );
  const clean =
    audit.code === 0 &&
    ecosystems.every((k) => audit.log.includes("Loaded " + k + " local db")) &&
    !/could not|failed to|no packages found/i.test(audit.log);
  checks.push({
    name: "dependencies",
    passed: clean,
    detail: clean ? "Offline OSV scan passed" : audit.log.slice(-1200),
  });
  return checks;
}
