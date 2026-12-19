import { extname } from "node:path";
import { fromBufferPromise } from "yauzl";
import { ensure } from "../domain/fs.js";
import type { Asset } from "../domain/types.js";

const archives = new Set([
  ".apk",
  ".aab",
  ".jar",
  ".aar",
  ".whl",
  ".vsix",
  ".nupkg",
  ".hap",
  ".xpi",
  ".ipa",
  ".war",
]);
const binary = new Set([
  ".exe",
  ".dll",
  ".sys",
  ".so",
  ".elf",
  ".dylib",
  ".wasm",
  ".class",
  ".dex",
  ".gguf",
  ".safetensors",
  ".sqlite",
  ".sqlite3",
  ".db",
  ".glb",
  ".dds",
  ".swf",
  ".wav",
  ".ogg",
  ".webp",
  ".pck",
  ".bin",
]);
export function inspection(path: string) {
  const ext = extname(path).toLowerCase();
  return archives.has(ext)
    ? "package inventory"
    : binary.has(ext)
      ? "file header"
      : undefined;
}
async function inventory(bytes: Buffer) {
  const zip = await fromBufferPromise(bytes, {
    lazyEntries: true,
    strictFileNames: true,
  });
  const names = new Set<string>(),
    counts = new Map<string, number>(),
    entries: string[] = [];
  let total = 0;
  try {
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName;
      ensure(
        names.size < 5000 &&
          name.length < 512 &&
          !names.has(name) &&
          !name.startsWith("/") &&
          !name.includes("\\") &&
          !/[\x00-\x1f:]/.test(name) &&
          !name.split("/").includes(".."),
        "Invalid package archive entry",
      );
      names.add(name);
      if (name.endsWith("/")) continue;
      total += entry.uncompressedSize;
      ensure(Number.isSafeInteger(total), "Package archive limit");
      const ext = extname(name).slice(1).toLowerCase();
      const key = /^[a-z0-9]{1,12}$/.test(ext) ? ext : "other";
      counts.set(key, (counts.get(key) ?? 0) + 1);
      if (
        entries.length < 100 ||
        (/(^|\/)(AndroidManifest\.xml|classes\d*\.dex|manifest\.json|package\.json|MANIFEST\.MF|METADATA|[^/]+\.nuspec)$/i.test(
          name,
        ) &&
          entries.length < 150)
      )
        entries.push(name + " (" + entry.uncompressedSize + " bytes)");
    }
  } finally {
    zip.close();
  }
  const types = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 24);
  return [
    "ZIP package, " + names.size + " entries, " + total + " declared bytes",
    "File types: " + types.map(([k, v]) => k + " " + v).join(", "),
    ...entries,
  ];
}
// Report only bounded header fields. Never load libraries, run code or deserialize models.
export function header(bytes: Buffer) {
  const ascii = (n: number) => bytes.toString("latin1", 0, n);
  const le = (i: number) => bytes.readUInt32LE(i);
  if (ascii(2) === "MZ" && bytes.length >= 64) {
    const p = le(60);
    ensure(p + 24 <= bytes.length && le(p) === 0x4550, "Unsupported PE header");
    const type = bytes.readUInt16LE(p + 4);
    const size = bytes.readUInt16LE(p + 20),
      optional = p + 24;
    ensure(
      size >= 2 && optional + size <= bytes.length,
      "Unsupported optional header",
    );
    const magic = bytes.readUInt16LE(optional);
    ensure([267, 523].includes(magic), "Unsupported PE variant");
    const directory = optional + (magic === 523 ? 112 : 96);
    const managed =
      directory + 120 <= optional + size &&
      le(directory - 4) > 14 &&
      le(directory + 112) > 0 &&
      le(directory + 116) > 0;
    return [
      "PE " +
        (magic === 523 ? 64 : 32) +
        " bit, machine " +
        ({ 332: "x86", 34404: "x64", 43620: "ARM64" }[type] ?? type),
      bytes.readUInt16LE(p + 6) + " sections",
      managed
        ? "CLR directory present (.NET candidate)"
        : "No declared CLR directory",
    ];
  }
  if (ascii(4) === "\x7fELF" && bytes.length >= 52) {
    ensure(bytes[4] !== 2 || bytes.length >= 64, "Unsupported ELF header");
    ensure(
      (bytes[4] === 1 || bytes[4] === 2) && (bytes[5] === 1 || bytes[5] === 2),
      "Unsupported ELF header",
    );
    const read = (i: number) =>
      bytes[5] === 1 ? bytes.readUInt16LE(i) : bytes.readUInt16BE(i);
    return [
      "ELF " + (bytes[4] === 2 ? 64 : 32) + " bit, machine " + read(18),
      read(bytes[4] === 2 ? 60 : 48) + " declared sections",
    ];
  }
  if (bytes.length >= 32 && [0xfeedface, 0xfeedfacf].includes(le(0)))
    return ["Mach-O, CPU " + le(4) + ", " + le(16) + " load commands"];
  if (ascii(4) === "\0asm" && bytes.length >= 8)
    return ["WebAssembly version " + le(4)];
  if (ascii(4) === "GGUF" && bytes.length >= 24 && [2, 3].includes(le(4)))
    return [
      "GGUF v" + le(4),
      bytes.readBigUInt64LE(8) +
        " tensors, " +
        bytes.readBigUInt64LE(16) +
        " metadata entries",
    ];
  if (
    ascii(6) === "SQLite" &&
    bytes.length >= 100 &&
    ascii(16) === "SQLite format 3\0"
  )
    return [
      "SQLite 3, " +
        (bytes.readUInt16BE(16) === 1 ? 65536 : bytes.readUInt16BE(16)) +
        " bytes per page",
      bytes.readUInt32BE(28) +
        " declared pages, schema format " +
        bytes.readUInt32BE(44),
    ];
  if (bytes.length >= 10 && bytes.readUInt32BE(0) === 0xcafebabe)
    return [
      "Java class candidate, version " +
        bytes.readUInt16BE(6) +
        "." +
        bytes.readUInt16BE(4),
    ];
  if (ascii(4) === "dex\n" && bytes.length >= 112)
    return ["Android DEX " + ascii(7).slice(4), le(96) + " class definitions"];
  if (ascii(4) === "glTF" && bytes.length >= 12)
    return ["GLB v" + le(4) + ", " + le(8) + " declared bytes"];
  if (ascii(4) === "DDS " && bytes.length >= 128)
    return ["DDS " + le(16) + " x " + le(12) + ", " + le(28) + " mip levels"];
  if (ascii(4) === "RIFF" && bytes.length >= 12)
    return [
      "RIFF " + ascii(12).slice(8) + ", " + (le(4) + 8) + " declared bytes",
    ];
  if (ascii(4) === "OggS" && bytes.length >= 27)
    return ["Ogg stream version " + bytes[4]];
  if (ascii(4) === "GDPC" && bytes.length >= 20)
    return [
      "Godot PCK format " +
        le(4) +
        ", engine " +
        [le(8), le(12), le(16)].join("."),
    ];
  if (["FWS", "CWS", "ZWS"].includes(ascii(3)) && bytes.length >= 8)
    return ["SWF v" + bytes[3] + ", " + le(4) + " declared bytes"];
  return ["Unrecognized or truncated header"];
}
export async function inspectAsset(asset: Asset) {
  const b = asset.bytes;
  let lines: string[];
  if (inspection(asset.path) === "package inventory")
    lines = await inventory(b);
  else if (asset.path.toLowerCase().endsWith(".safetensors")) {
    const size = Number(b.readBigUInt64LE());
    ensure(
      size > 1 && size <= 1048576 && size + 8 <= b.length,
      "Model header limit",
    );
    const obj = JSON.parse(b.toString("utf8", 8, 8 + size));
    ensure(
      obj && typeof obj === "object" && !Array.isArray(obj),
      "Unsupported tensor declarations",
    );
    const keys = Object.keys(obj).filter((k) => k !== "__metadata__");
    lines = [
      "Safetensors entries: " + keys.length,
      ...keys
        .slice(0, 48)
        .map(
          (k) =>
            k.slice(0, 120) +
            " " +
            String(obj[k]?.dtype ?? "unknown").slice(0, 16),
        ),
    ];
  } else lines = header(b);
  return {
    ...asset,
    bytes: Buffer.from(
      [b.length + " bytes", ...lines]
        .map((s) => s.replace(/[\x00-\x1f]/g, " "))
        .join("\n"),
    ),
  };
}
