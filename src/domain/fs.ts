import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  readFileSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  realpathSync,
  openSync,
  fstatSync,
  closeSync,
  constants,
} from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
export const root = realpathSync(process.cwd());
export const home = fileURLToPath(new URL("../../", import.meta.url));
export const hash = (v: Buffer | string) =>
  createHash("sha256").update(v).digest("hex");
export function ensure(ok: unknown, msg: string): asserts ok {
  if (!ok) throw new Error(msg);
}
export function safe(base: string, name: string) {
  ensure(
    name.length < 512 &&
      !/[\x00-\x1f\\:,]/.test(name) &&
      name.split("/").every((p) => p && p !== "." && p !== ".."),
    "Unsafe relative path",
  );
  let cur = resolve(base);
  for (const part of name.split("/")) {
    cur = join(cur, part);
    ensure(
      !lstatSync(cur, { throwIfNoEntry: false })?.isSymbolicLink(),
      "Symlinks are forbidden",
    );
  }
  return cur;
}
export function local(name: string) {
  return safe(root, name);
}
export function privateFile(name: string) {
  return local(".genie/" + name);
}
export function readBounded(path: string, limit = 16 * 1024 * 1024) {
  const fd = openSync(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const s = fstatSync(fd);
    ensure(
      s.isFile() && s.nlink === 1 && s.size <= limit,
      "Expected regular, bounded, unlinked file",
    );
    const data = readFileSync(fd);
    ensure(data.length === s.size, "Input changed during read");
    return data;
  } finally {
    closeSync(fd);
  }
}
export function atomic(file: string, data: string | Buffer) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + "." + randomUUID() + ".tmp";
  writeFileSync(tmp, data, { flag: "wx", mode: 0o600, flush: true });
  renameSync(tmp, file);
}
export function json<T>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}
export function save(file: string, v: unknown) {
  atomic(file, JSON.stringify(v, null, 2) + "\n");
}
export function initialConfig() {
  const dest = local("genie.config.json");
  ensure(!existsSync(dest), "Configuration already exists");
  writeFileSync(dest, readFileSync(join(home, "genie.config.json")), {
    flag: "wx",
  });
}
