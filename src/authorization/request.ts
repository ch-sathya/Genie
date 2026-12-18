import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { local, save, ensure, atomic } from "../domain/fs.js";
import { authorize } from "./index.js";

// This is a CLI-only attestation for text supplied directly by the operator.
// File paths, URLs and other references in the request are never opened.
export function approveRequest(text: string) {
  ensure(
    text.trim() && Buffer.byteLength(text) <= 65536 && !text.includes("\0"),
    "Provide a nonempty prompt up to 64 KiB",
  );
  const dir = ".genie-requests/" + randomUUID();
  mkdirSync(local(dir), { mode: 0o700, recursive: true });
  const requirements = dir + "/requirements.md",
    manifest = dir + "/manifest.json";
  atomic(local(requirements), text);
  save(local(manifest), {
    basis: "owned",
    purpose: "local-clean-room",
    permission: "Operator approved the original text of this request only",
    inputs: [{ path: requirements, role: "requirements" }],
  });
  authorize(manifest);
  return manifest;
}
