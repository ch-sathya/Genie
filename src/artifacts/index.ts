import { fromBufferPromise } from "yauzl";
import { inspection, inspectAsset } from "./inspect.js";
import { extname } from "node:path";
import { ensure, hash } from "../domain/fs.js";
import type { Asset } from "../domain/types.js";

export async function expand(assets: Asset[]) {
  const files: Asset[] = [],
    skipped: string[] = [];
  let nestedPackages = 0;
  let left = 48 * 1024 * 1024,
    count = 0;
  async function add(a: Asset) {
    if (inspection(a.path)) {
      ensure(a.role === "reference", "Unsupported requirement format");
      if (inspection(a.path) === "package inventory")
        ensure(++nestedPackages <= 16, "Package inventory limit");
      files.push(await inspectAsset(a));
      return;
    }
    if (
      !/\.(md|txt|json|ya?ml|har|trace|network|jsonl|[cm]?[jt]sx?|py|html?|css|map|java|kt|cs|go|rs)$/i.test(
        a.path,
      )
    ) {
      ensure(a.role === "reference", "Unsupported requirement format");
      skipped.push(hash(a.path));
      return;
    }
    ensure(a.bytes.length <= 4 * 1024 * 1024, "File exceeds parser limit");
    files.push(a);
  }
  for (const a of assets) {
    if (a.role === "logo") continue;
    if (extname(a.path).toLowerCase() !== ".zip") {
      await add(a);
      continue;
    }
    const zip = await fromBufferPromise(a.bytes, {
      lazyEntries: true,
      strictFileNames: true,
    });
    const names = new Set<string>();
    try {
      for await (const e of zip.eachEntry()) {
        const name = e.fileName;
        ensure(
          ++count <= 1000 &&
            name.length <= 256 &&
            !names.has(name) &&
            !name.includes("\\") &&
            !name.startsWith("/") &&
            !name.split("/").includes("..") &&
            !/^[A-Za-z]:/.test(name),
          "Invalid archive entry",
        );
        names.add(name);
        const mode = (e.externalFileAttributes >>> 16) & 0xf000;
        ensure(
          [0, 0x4000, 0x8000].includes(mode) &&
            !e.isEncrypted() &&
            !name.endsWith(".zip"),
          "Unsupported archive entry",
        );
        if (name.endsWith("/")) continue;
        left -= e.uncompressedSize;
        ensure(
          left >= 0 &&
            e.uncompressedSize <= 4 * 1024 * 1024 &&
            e.uncompressedSize <= Math.max(65536, e.compressedSize * 200),
          "Archive expansion limit",
        );
        const chunks: Buffer[] = [];
        let n = 0;
        for await (const chunk of await zip.openReadStreamPromise(e)) {
          n += chunk.length;
          ensure(n <= e.uncompressedSize, "Invalid entry length");
          chunks.push(chunk);
        }
        ensure(n === e.uncompressedSize, "Truncated archive entry");
        const bytes = Buffer.concat(chunks);
        await add({
          ...a,
          path: a.path + "!/" + name,
          bytes,
          hash: hash(bytes),
        });
      }
    } finally {
      zip.close();
    }
  }
  return { files, skipped };
}
