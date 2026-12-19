import { randomUUID } from "node:crypto";
import { statSync } from "node:fs";
import { userInfo } from "node:os";
import { extname } from "node:path";
import { settings, authorize, approved } from "../authorization/index.js";
import {
  ensure,
  local,
  atomic,
  save,
  hash,
  json,
  readBounded,
  privateFile,
} from "../domain/fs.js";
import { runId } from "../domain/types.js";
import type { Attachment } from "../studio/http.js";
import { route, Request, type Wish } from "./types.js";
import { loadSkill } from "../skills/index.js";
export const job = (id: string, name = "state.json") =>
  privateFile("wishes/" + runId.parse(id) + "/" + name);
export const maxBytes = 128 * 1024 * 1024;
export function approveWish(input: unknown, files: Attachment[] = []) {
  const r = Request.parse(input),
    c = settings(),
    id = randomUUID(),
    created = new Date().toISOString();
  ensure(
    files.length <= 32 &&
      files.reduce((n, f) => n + f.bytes.length, 0) <= maxBytes,
    "Maximum 32 files and 128 MiB",
  );
  ensure(
    Number(!!r.skill) + Number(!!r.create) + Number(!!r.recipe) <= 1 &&
      (!r.definition || r.create),
    "Choose one skill or project",
  );
  if (r.game)
    ensure(
      !files.length && !r.recipe && !r.skill && !r.create && r.mode === "auto",
      "Use the game builder without attachments or another mode",
    );
  if (r.skill) loadSkill(r.skill);
  let mode = route(r);
  if (
    mode === "auto" &&
    files.some((f) =>
      /\.(zip|har|trace|network|md|tsx?|jsx?|py|html?|css|map|cs|java|kt|rs|go|apk|jar|wasm|dll|exe|whl|elf)$/i.test(
        f.name,
      ),
    )
  )
    mode = "software";
  ensure(
    mode !== "editor" || files.length === 0,
    "Attach media in the editor after launch, or select video for a finished edit",
  );
  ensure(
    !r.model || !c.endpoint,
    "Remove the GGUF override when using an API provider",
  );
  if (r.model)
    ensure(
      statSync(local("models/" + r.model), { throwIfNoEntry: false })?.isFile(),
      "Choose an installed local GGUF",
    );
  ensure(
    !r.recipe || JSON.stringify(r.recipe).length < 256000,
    "Creative project too large",
  );
  const dir = ".genie-requests/" + id;
  const items = files.map(({ name, bytes }, i) => {
    const ext = extname(name).toLowerCase();
    ensure(
      /^\.[a-z0-9]{1,12}$/.test(ext) && bytes.length,
      "Expected a nonempty file with extension",
    );
    const file = "asset-" + i + ext,
      path = dir + "/" + file;
    atomic(local(path), bytes);
    return { path, file, sha256: hash(bytes) };
  });
  let software: string | undefined;
  if (mode === "software" || (mode === "auto" && files.length === 0)) {
    const path = dir + "/requirements.md";
    atomic(local(path), r.text);
    software = dir + "/manifest.json";
    save(local(software), {
      basis: "written-permission",
      purpose: "local-clean-room",
      permission: "Approved by local operator for independent implementation",
      inputs: [
        { path, role: "requirements" },
        ...items.map((a) => ({ path: a.path, role: "reference" })),
      ],
    });
    authorize(software);
  }
  const manifest = { id, mode, request: r, items, software };
  save(job(id, "manifest.json"), manifest);
  save(job(id, "receipt.json"), {
    operator: userInfo().username,
    created,
    config: hash(JSON.stringify(c)),
    manifest: hash(readBounded(job(id, "manifest.json"))),
  });
  const state: Wish = {
    id,
    text: r.text,
    mode,
    created,
    stage: "Approved",
    status: "ready",
    steps: ["Approved"],
    checks: [],
    artifacts: [],
    tokens: 0,
    elapsedMs: 0,
    attempts: 0,
  };
  save(job(id), state);
  return state;
}
export function validated(id: string) {
  const receipt = json<{ manifest: string; config: string }>(
    job(id, "receipt.json"),
  );
  const config = settings(),
    bytes = readBounded(job(id, "manifest.json"));
  ensure(
    receipt.config === hash(JSON.stringify(config)) &&
      receipt.manifest === hash(bytes),
    "Wish or configuration changed. Reapprove",
  );
  const m = JSON.parse(bytes.toString()) as {
    id: string;
    mode: Wish["mode"];
    request: Request;
    items: { path: string; file: string; sha256: string }[];
    software?: string;
  };
  ensure(m.id === id, "Approval mismatch");
  if (m.software) approved(m.software);
  const files = m.items.map((a) => {
    const bytes = readBounded(local(a.path), maxBytes);
    ensure(hash(bytes) === a.sha256, "Attachment changed. Reapprove");
    return { name: a.file, bytes };
  });
  return { ...m, request: Request.parse(m.request), config, files };
}
