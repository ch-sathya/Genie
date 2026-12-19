import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { home } from "../domain/fs.js";
import ts from "typescript";
import { parser } from "@lezer/python";
import { parse } from "yaml";
import { hash, ensure } from "../domain/fs.js";
import { inspection } from "../artifacts/inspect.js";
import { expand } from "../artifacts/index.js";
import type { Asset } from "../domain/types.js";
import type { Evidence, Fact, Edge } from "../evidence/types.js";

export function redact(s: string) {
  return s
    .replace(/https?:\/\/[^\s/]+/gi, "")
    .replace(/\?[^\s]*/g, "")
    .replace(
      /(?:bearer|password|token|authorization|cookie|secret|api[_-]?key)["\s:=]+[^\s,]+/gi,
      "[redacted]",
    )
    .replace(/[\w.+-]+@[\w.-]+\.\w+/g, "[email]")
    .replace(/[A-Za-z0-9_+/=-]{36,}/g, "[opaque]");
}
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
export async function analyze(
  assets: Asset[],
  expanded?: Awaited<ReturnType<typeof expand>>,
) {
  const { files, skipped } = expanded ?? (await expand(assets));
  const facts: Fact[] = [],
    inferred: Edge[] = [],
    unknowns: string[] = [];
  const limitations = [
    "Static and recorded observations only. No source executed or endpoints contacted.",
  ];
  if (skipped.length)
    limitations.push(`${skipped.length} unparsed assets excluded`);
  for (const a of files) {
    const body = new TextDecoder("utf8", { fatal: true }).decode(a.bytes);
    let previousEvent: string | undefined;
    const start = facts.length;
    function add(location: string, method: string, value: string) {
      ensure(
        facts.length < 3000 && value.length <= 2048,
        "Evidence limit reached. Split the input set.",
      );
      const observation = redact(value),
        id = hash(JSON.stringify([a.hash, location, method, observation]));
      facts.push({ id, artifact: a.hash, location, method, observation });
      return id;
    }
    function dependency(line: number, target: string) {
      const id = add("line " + line, "import", "imports " + target);
      inferred.push({
        from: a.hash,
        to: hash(target),
        relation: "may depend on",
        support: [id],
      });
    }
    function event(value: unknown, i: number) {
      const item = record(value),
        e = item.snapshot ? record(item.snapshot) : item,
        req = record(e.request),
        res = record(e.response);
      const path =
        typeof req.url === "string"
          ? req.url.split(/[?#]/)[0]?.replace(/^https?:\/\/[^/]+/, "")
          : "";
      const fields = [
        req.method,
        path,
        res.status,
        e.type,
        e.action,
        e.apiName,
        e.method,
        e.status,
      ].filter((v) => typeof v === "string" || typeof v === "number");
      if (fields.length) {
        const eventId = add("event " + i, "recording", fields.join(" "));
        if (previousEvent)
          inferred.push({
            from: previousEvent,
            to: eventId,
            relation: "possible state transition",
            support: [previousEvent, eventId],
          });
        previousEvent = eventId;
      }
    }
    const kind = inspection(a.path);
    if (kind) {
      body.split("\n").forEach((v, i) => add("record " + (i + 1), kind, v));
      if (body.includes("Unrecognized or truncated"))
        unknowns.push("Unrecognized header for " + a.hash);
      if (
        !limitations.includes(
          "Header and package inventories report declarations only. No code or signatures verified.",
        )
      )
        limitations.push(
          "Header and package inventories report declarations only. No code or signatures verified.",
        );
    } else if (/\.(html?|css|java|kt|cs|rs|go)$/i.test(a.path)) {
      const web = /\.html?$/i.test(a.path),
        style = /\.css$/i.test(a.path);
      const lines = body.split("\n");
      for (const [i, line] of lines.entries()) {
        const location = "line " + (i + 1);
        if (web) {
          for (const tag of line.matchAll(
            /<(button|form|input|select|textarea|a|script|link|nav|main|video|canvas|img)\b([^>]{0,1200})>/gi,
          )) {
            const attrs = [
              ...tag[2]!.matchAll(
                /\s(aria-label|role|href|src|method|action|type|id|name)\s*=\s*["']([^"']{1,180})["']/gi,
              ),
            ].map((v) => v[1] + "=" + v[2]);
            add(location, "HTML element", tag[1] + " " + attrs.join(" "));
          }
        } else if (style) {
          for (const match of line.matchAll(/([^{};]{1,260})\{/g))
            add(location, "CSS selector", match[1]!.trim());
        } else {
          const decl =
            /^\s*(?:(?:public|internal|open|private|protected|sealed|abstract|final|static|async|pub|export)\s+)*(class|enum|interface|struct|record|func|fn|fun|trait|object|namespace|package|import|use|using|type)\s+([\w.:/]+)/.exec(
              line,
            );
          if (decl)
            add(
              location,
              "source declaration",
              decl[1] + " " + decl[2]!.slice(0, 160),
            );
        }
      }
      limitations.push(
        "Line-based source candidates may omit multiline declarations or include comments: " +
          a.hash,
      );
    } else if (/\.map$/i.test(a.path)) {
      const map = record(JSON.parse(body));
      ensure(
        map.version === 3 &&
          Array.isArray(map.sources) &&
          map.sources.length <= 2500,
        "Unsupported source map",
      );
      for (const [i, source] of map.sources.entries())
        if (typeof source === "string")
          add("sources[" + i + "]", "source map", source.slice(0, 512));
    } else if (/\.[cm]?[jt]sx?$/i.test(a.path)) {
      const source = ts.createSourceFile(a.path, body, ts.ScriptTarget.Latest);
      function visit(n: ts.Node) {
        const line =
          source.getLineAndCharacterOfPosition(n.getStart(source)).line + 1;
        if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier))
          dependency(line, n.moduleSpecifier.text);
        if (ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n))
          add(
            "line " + line,
            "declaration",
            ts.SyntaxKind[n.kind] + " " + (n.name?.text ?? "anonymous"),
          );
        if (
          ts.isCallExpression(n) &&
          ts.isPropertyAccessExpression(n.expression) &&
          /^(get|post|put|delete|patch)$/i.test(n.expression.name.text) &&
          n.arguments[0] &&
          ts.isStringLiteral(n.arguments[0])
        )
          add(
            "line " + line,
            "route candidate",
            n.expression.name.text + " " + n.arguments[0].text,
          );
        if (
          ts.isCallExpression(n) &&
          n.arguments[0] &&
          ts.isStringLiteral(n.arguments[0])
        ) {
          const callee = ts.isIdentifier(n.expression)
            ? n.expression.text
            : ts.isPropertyAccessExpression(n.expression)
              ? n.expression.name.text
              : "";
          if (callee === "require") dependency(line, n.arguments[0].text);
          else if (
            [
              "addEventListener",
              "handle",
              "invoke",
              "send",
              "on",
              "fetch",
            ].includes(callee)
          )
            add(
              "line " + line,
              "interaction candidate",
              callee + " " + n.arguments[0].text.slice(0, 300),
            );
        }
        ts.forEachChild(n, visit);
      }
      visit(source);
    } else if (a.path.endsWith(".py")) {
      if (a.bytes.length <= 512 * 1024) {
        const result = spawnSync(
          process.platform === "win32" ? "python" : "python3",
          ["-I", "-S", "-B", join(home, "scripts", "python-facts.py")],
          {
            input: body,
            encoding: "utf8",
            timeout: 3000,
            maxBuffer: 1024 * 1024,
            windowsHide: true,
          },
        );
        if (result.status === 0) {
          const rows = JSON.parse(result.stdout) as [number, string, string][];
          for (const [line, method, value] of rows) {
            if (method === "import") dependency(line, value);
            else add("line " + line, method, value);
          }
          if (!rows.length)
            unknowns.push("No interpretable behavior for " + a.hash);
          continue;
        }
      }
      limitations.push("Used fallback Python parser for " + a.hash);
      const starts = [0];
      for (const m of body.matchAll(/\n/g)) starts.push(m.index + 1);
      let line = 1;
      parser.parse(body).iterate({
        enter(n) {
          while (starts[line] !== undefined && starts[line]! <= n.from) line++;
          if (n.name === "ImportStatement")
            dependency(line, body.slice(n.from, n.to));
          if (
            ["FunctionDefinition", "ClassDefinition", "Decorator"].includes(
              n.name,
            )
          )
            add(
              "line " + line,
              "declaration",
              body.slice(n.from, n.to).split(/[:\n]/)[0]!.split("(")[0]!,
            );
          if (n.type.isError)
            unknowns.push("Python parse error at " + a.hash + ":" + line);
        },
      });
    } else if (/\.(trace|network|jsonl)$/i.test(a.path)) {
      body.split(/\r?\n/).forEach((l, i) => {
        if (l.trim()) event(JSON.parse(l), i);
      });
    } else if (/\.(json|ya?ml|har)$/i.test(a.path)) {
      const raw: unknown = /\.ya?ml$/i.test(a.path)
        ? parse(body, { maxAliasCount: 0 })
        : JSON.parse(body);
      const doc = record(raw),
        events = record(doc.log).entries ?? doc.events ?? raw;
      if (doc.openapi || doc.swagger) {
        for (const [path, ops] of Object.entries(record(doc.paths)))
          for (const method of Object.keys(record(ops)))
            if (/^(get|post|put|delete|patch|head|options)$/i.test(method))
              add(
                "paths/" + path + "/" + method,
                "OpenAPI",
                method.toUpperCase() + " " + path,
              );
      } else if (Array.isArray(events) && a.role === "reference") {
        if (
          events.some(
            (x) => record(x).action || record(x).type || record(x).request,
          )
        )
          events.forEach(event);
        else add("$", "specification", JSON.stringify(events));
      } else if (a.role === "requirements" || doc.requirements || doc.behaviors)
        add("$", "specification", JSON.stringify(raw));
      else if (doc.description || doc.spec || doc.features)
        add("$", "specification", JSON.stringify(doc));
      else add("$", "structure", "Fields: " + Object.keys(doc).join(", "));
    } else {
      body.split(/\r?\n/).forEach((line, i) => {
        for (let offset = 0; offset < line.length; offset += 1800) {
          const value = line.slice(offset, offset + 1800).trim();
          if (value)
            add(
              "line " +
                (i + 1) +
                (line.length > 1800 ? " offset " + offset : ""),
              a.role,
              value,
            );
        }
      });
    }
    if (start === facts.length)
      unknowns.push("No interpretable behavior for " + a.hash);
  }
  ensure(
    files.some(
      (a) =>
        a.role === "requirements" && facts.some((f) => f.artifact === a.hash),
    ),
    "Empty requirements",
  );
  const data = {
    artifacts: files.map((a) => ({ id: a.hash, path: a.path, role: a.role })),
    facts,
    inferred,
    limitations,
    unknowns,
  };
  const evidence: Evidence = {
    version: 1,
    id: hash(JSON.stringify(data)),
    ...data,
  };
  return { evidence, files };
}
